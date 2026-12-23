import { Room, Client, CloseCode } from "colyseus";

import { CLOCK_SLACK_MS, COMMANDS_PER_SECOND, COMMAND_BURST, LAZY_SAVE_MS, LEADERBOARD_EVERY_MS, MOVED_CODE, NAME_MAX, PFP_MAX_LEN, RECONNECT_SECONDS, ROOM_MAX_CLIENTS } from "../constants.js";
import { verifyAdReward, verifyGameToken, legionId } from "../boxity.js";
import { getPlayers, type PlayerDoc } from "../db.js";
import { topDepths } from "../leaderboard.js";
import { HOLE_END } from "../rules/balance.js";
import { awardBadges, live, loadBadges, onLiveEvents, trackPlayer, VIDEO_ITEM, videosNeeded } from "../platform.js";
import { cleanBase, cleanLook, eggIdOf } from "../roster.js";
import { Game, newSave, readSave, sumOf, type Command } from "../rules/game.js";
import { PlayerState, WorldState } from "./schema/WorldState.js";

const cleanName = (raw: unknown): string => (typeof raw === "string" ? raw.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, NAME_MAX) : "");
const cleanPfp = (raw: unknown): string => (typeof raw === "string" && raw.length <= PFP_MAX_LEN && /^https?:\/\//i.test(raw) ? raw : "");
const LAZY = new Set<Command["do"]>(["rep", "tick"]);

// One connected player. `game` is the server's own copy: null until the save has been read,
// and for guests, who play on the copy in their browser.
interface Session {
  id: string; // sessionId. The Client object itself is a new one after every reconnection: see tell()
  userId: string; // "" = guest
  game: Game | null;
  bonus: number; // verified rewarded ads not yet paid out
  crate: number; // verified video crates not yet paid out
  videos: number; // videos watched toward the next crate
  record: number;
  tokens: number; // commands it may still send right now
  tokensAt: number;
  writing: boolean;
  dirty: boolean;
  lazy: { clear(): void } | null;
}

/**
 * Room every client joins via `client.joinOrCreate("world")`, then says who it is with `identify`.
 *
 * The rules (src/rules, copied from the game) run here on the server's own save. The client runs
 * the same command on its copy at once and sends it here as `do`; the server repeats it, checks it
 * and answers `ok` with a fingerprint, or `save` with the save that counts.
 *
 * Client -> server: `do` { seq, at, c }, `sync` {}, `identify` { token, username, pfp }, `depth` { m },
 *   `move` { x, y, z, yaw, speed, vy, flags, layer, egg, emote }, `look` {...}, `base` {...},
 *   `ad` { token } (a rewarded ad or video-item token).
 * Server -> client: `save` { save, now, why? }, `guest` { now }, `ok` { seq, sum }, `offline` {}
 *   (the save could not be reached), `moved` {} (playing elsewhere), `board` { rows },
 *   `adOk` { crate } (send the `bonus` command now), `video` { n, of }, `events` { knobs, events }.
 */
export class WorldRoom extends Room<{ state: WorldState }> {
  state = new WorldState();
  maxClients = ROOM_MAX_CLIENTS;
  private sessions = new Map<string, Session>();
  private asked = new Map<string, number>(); // sessionId -> latest identify

  messages = {
    do: (client: Client, msg: { seq?: unknown; at?: unknown; c?: unknown }) => {
      const s = this.sessions.get(client.sessionId);
      // Another device took over while this one was away.
      if (!s) return client.send("moved", {});
      if (!s.game || !this.spend(s)) return;
      const { save } = s.game;
      const c = msg?.c as Command;
      if (!c || typeof c !== "object" || typeof c.do !== "string" || !Number.isInteger(msg.seq)) return this.sendSave(s, "bad");
      // A reward is only paid against an ad this server has verified.
      if (c.do === "bonus" && (msg.seq as number) === save.seq + 1) {
        const kind = c.crate ? "crate" : "bonus";
        if (s[kind] < 1) return this.sendSave(s, "no-ad");
        s[kind]--;
      }
      // Sent twice (after a reconnect, or a double tap): done already, never done again.
      if ((msg.seq as number) <= save.seq) return client.send("ok", { seq: save.seq, sum: sumOf(save) });
      if (msg.seq !== save.seq + 1) return this.sendSave(s, "gap");
      const now = Date.now();
      const at = typeof msg.at === "number" && Number.isFinite(msg.at) ? Math.min(now + CLOCK_SLACK_MS, msg.at) : now;
      let no: string | null;
      try {
        no = s.game.run(c, at);
      } catch (err) {
        console.warn("[WorldRoom] command failed", c.do, err);
        no = "error";
      }
      if (no) return this.sendSave(s, no);
      client.send("ok", { seq: s.game.save.seq, sum: sumOf(s.game.save) });
      if (LAZY.has(c.do)) this.writeSoon(s);
      else void this.write(s);
    },
    // The client noticed that its copy differs.
    sync: (client: Client) => {
      const s = this.sessions.get(client.sessionId);
      if (s?.game && this.spend(s)) this.sendSave(s, "sync");
    },
    identify: (client: Client, msg: { token?: unknown; username?: unknown; pfp?: unknown }) => void this.identify(client, msg),
    move: (client: Client, m: any) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !m || typeof m !== "object") return;
      const n = (v: unknown, limit: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-limit, Math.min(limit, v)) : 0);
      p.x = n(m.x, 200);
      p.y = n(m.y, HOLE_END + 100);
      p.z = n(m.z, 200);
      p.yaw = n(m.yaw, 100);
      p.speed = n(m.speed, 100);
      p.vy = n(m.vy, 200);
      p.flags = (n(m.flags, 255) & 31) | 32;
      p.layer = Math.max(0, Math.floor(n(m.layer, 255)));
      p.egg = eggIdOf(m.egg);
      p.emote = typeof m.emote === "string" && /^[\w-]{1,64}$/.test(m.emote) ? m.emote : "";
    },
    look: (client: Client, m: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) p.look = cleanLook(m);
    },
    base: (client: Client, m: unknown) => {
      const p = this.state.players.get(client.sessionId);
      if (p) p.base = cleanBase(m);
    },
    ad: (client: Client, msg: { token?: unknown }) => void this.ad(client, msg?.token),
    // How deep the sender is, for the heads on everybody's depth bar.
    depth: (client: Client, msg: { m?: unknown }) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof msg?.m === "number" && Number.isFinite(msg.m)) p.depth = msg.m < 0 ? -1 : Math.min(HOLE_END, msg.m);
    },
  };

  onCreate() {
    this.clock.setInterval(() => void this.board(), LEADERBOARD_EVERY_MS);
    this.stopEvents = onLiveEvents(() => this.broadcast("events", live));
  }
  private stopEvents = () => {};

  // Nothing is sent before the client's `identify`: until then it may not be listening.
  onJoin(client: Client) {
    const taken = new Set<number>();
    this.state.players.forEach((p) => taken.add(p.plot));
    const player = new PlayerState();
    while (taken.has(player.plot)) player.plot++;
    this.state.players.set(client.sessionId, player);
  }

  // A deliberate `room.leave()` closes with CONSENTED -- drop the player at once. Anything
  // else (WiFi blip, backgrounded tab) gets RECONNECT_SECONDS to reconnect with the same session.
  async onLeave(client: Client, code?: number) {
    if (code !== CloseCode.CONSENTED && code !== MOVED_CODE) {
      try {
        await this.allowReconnection(client, RECONNECT_SECONDS);
        return;
      } catch {
        // Gone for good.
      }
    }
    await this.forget(client.sessionId);
  }
  async onDispose() {
    this.stopEvents();
    await Promise.all([...this.sessions.keys()].map((id) => this.forget(id)));
  }

  private async forget(sessionId: string) {
    const s = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    this.state.players.delete(sessionId);
    this.asked.delete(sessionId);
    if (s?.lazy) await this.write(s);
  }

  // Token bucket: honest players never notice it.
  private spend(s: Session): boolean {
    const now = Date.now();
    s.tokens = Math.min(COMMAND_BURST, s.tokens + ((now - s.tokensAt) / 1000) * COMMANDS_PER_SECOND);
    s.tokensAt = now;
    if (s.tokens < 1) return false;
    s.tokens--;
    return true;
  }

  private listen(s: Session, game: Game): Game {
    game.on((e) => {
      if (e.type === "dive" && e.result.depth > s.record) s.record = e.result.depth;
    });
    return game;
  }

  private sendSave(s: Session, why: string) {
    this.tell(s, "save", { save: s.game!.save, now: Date.now(), why });
  }

  // First thing after joining, and again when a guest signs in (or out) in the middle of a session.
  // The account is whoever Boxity says the token belongs to.
  private async identify(client: Client, who: { token?: unknown; username?: unknown; pfp?: unknown }) {
    let p = this.state.players.get(client.sessionId);
    if (!p) return;
    const turn = (this.asked.get(client.sessionId) ?? 0) + 1;
    this.asked.set(client.sessionId, turn);
    const token = typeof who?.token === "string" && who.token.length <= 8192 ? who.token : "";
    const user = token ? await verifyGameToken(token) : null;
    p = this.state.players.get(client.sessionId);
    if (!p || this.asked.get(client.sessionId) !== turn) return; // gone, or asked again meanwhile
    p.username = cleanName(user?.username) || cleanName(who?.username) || p.username;
    p.pfp = cleanPfp(user?.pfp) || cleanPfp(who?.pfp);
    void this.board(client);
    client.send("events", live);
    // Signed in but not verifiable just now: nothing is loaded or stored, the client asks again.
    if (token && !user) return client.send("offline", {});
    const userId = user?.id ?? "";
    p.uid = userId;
    const before = this.sessions.get(client.sessionId);
    if (before && before.userId === userId && (before.game || !userId)) return this.greet(before);
    if (before?.lazy) await this.write(before);

    const s: Session = { id: client.sessionId, userId, game: null, bonus: 0, crate: 0, videos: 0, record: 0, tokens: COMMAND_BURST, tokensAt: Date.now(), writing: false, dirty: false, lazy: null };
    this.sessions.set(client.sessionId, s);
    const players = getPlayers();
    if (!userId || !players) return client.send("guest", { now: Date.now() });

    // One account, one player: the older session stops here...
    for (const [id, other] of this.sessions) {
      if (other === s || other.userId !== userId) continue;
      if (other.lazy) await this.write(other);
      await this.moved(id, other);
    }
    try {
      // ...and this one is written down as the only one that may save, for other servers to see.
      const doc = await players.findOneAndUpdate({ _id: userId }, { $set: { session: client.sessionId } }, { returnDocument: "after" });
      if (this.sessions.get(client.sessionId) !== s) return; // left, or somebody else by now
      const now = Date.now();
      const save = doc ? readSave(doc.save, now) : newSave(now, Math.floor(Math.random() * 2 ** 32));
      if (!save) throw new Error(`unreadable save of ${userId.length}-letter id`);
      s.record = doc?.record || 0;
      s.videos = doc?.videos || 0;
      s.game = this.listen(s, new Game(save));
      this.sendSave(s, "loaded");
      this.tell(s, "video", { n: s.videos, of: videosNeeded() });
      if (!doc) void this.write(s);
      void loadBadges(userId).then(() => s.game && awardBadges(userId, s.game.save, s.record));
    } catch (err) {
      // Never play on from nothing: that would overwrite a save that exists.
      console.warn("[WorldRoom] load failed", err);
      this.sessions.delete(client.sessionId);
      client.send("offline", {});
    }
  }

  // The same person asking again (a new name, or after a reconnect).
  private greet(s: Session) {
    if (s.game) this.sendSave(s, "loaded");
    else this.tell(s, "guest", { now: Date.now() });
  }

  // A rewarded ad finished: verify its token, then let the client claim it.
  private async ad(client: Client, token: unknown) {
    const s = this.sessions.get(client.sessionId);
    if (!s?.game || !this.spend(s)) return;
    const reward = await verifyAdReward(token);
    if (!reward.valid || this.sessions.get(s.id) !== s) return;
    if (reward.userId && legionId(reward.userId) !== legionId(s.userId)) return;
    if (reward.placement === "free-money") {
      s.bonus++;
      this.tell(s, "adOk", { crate: false });
    } else if (reward.placement === `item-${VIDEO_ITEM}`) {
      if (++s.videos >= videosNeeded()) {
        s.videos = 0;
        s.crate++;
        this.tell(s, "adOk", { crate: true });
      }
      this.tell(s, "video", { n: s.videos, of: videosNeeded() });
      void this.write(s);
    }
  }

  private async moved(id: string, s: Session) {
    this.sessions.delete(id);
    this.state.players.delete(id);
    this.tell(s, "moved", {});
    this.clients.find((c) => c.sessionId === id)?.leave(MOVED_CODE);
  }

  private tell(s: Session, type: string, message: unknown) {
    try {
      this.clients.find((c) => c.sessionId === s.id)?.send(type, message);
    } catch {
      // Gone meanwhile.
    }
  }

  private writeSoon(s: Session) {
    s.lazy ??= this.clock.setTimeout(() => void this.write(s), LAZY_SAVE_MS);
  }

  // One write at a time per player; what changes meanwhile goes with the next one.
  private async write(s: Session): Promise<void> {
    s.lazy?.clear();
    s.lazy = null;
    s.dirty = true;
    if (s.writing) return;
    s.writing = true;
    try {
      while (s.dirty) {
        s.dirty = false;
        const players = getPlayers();
        if (!players || !s.game || !s.userId) return;
        const username = this.state.players.get(s.id)?.username || "Player";
        const doc: Omit<PlayerDoc, "_id"> = { username, save: structuredClone(s.game.save), record: s.record, videos: s.videos, session: s.id, updatedAt: new Date() };
        trackPlayer(s.userId, s.game.save, s.record);
        awardBadges(s.userId, s.game.save, s.record);
        const own = await players.updateOne({ _id: s.userId, session: s.id }, { $set: doc });
        if (own.matchedCount) continue;
        // Not there yet, or taken over by a newer session.
        if (await players.findOne({ _id: s.userId }, { projection: { _id: 1 } })) {
          await this.moved(s.id, s);
          return;
        }
        await players.insertOne({ _id: s.userId, ...doc });
      }
    } catch (err) {
      console.warn("[WorldRoom] save failed", err);
      if (this.sessions.get(s.id) === s) {
        this.tell(s, "offline", {});
        this.writeSoon(s); // tries again
      }
    } finally {
      s.writing = false;
    }
  }

  private async board(only?: Client) {
    const rows = await topDepths();
    for (const c of only ? [only] : this.clients) {
      try {
        c.send("board", { rows });
      } catch {
        // Gone meanwhile.
      }
    }
  }
}
