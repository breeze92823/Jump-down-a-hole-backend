import { Room, Client, CloseCode } from "colyseus";

import { CLOCK_SLACK_MS, COMMANDS_PER_SECOND, COMMAND_BURST, GUEST_ID_PREFIX, LAZY_SAVE_MS, LEADERBOARD_EVERY_MS, MOVED_CODE, NAME_MAX, PFP_MAX_LEN, RECONNECT_SECONDS, ROOM_MAX_CLIENTS } from "../constants.js";
import { getPlayers, type PlayerDoc } from "../db.js";
import { topDepths } from "../leaderboard.js";
import { HOLE_END } from "../rules/balance.js";
import { Game, readSave, sumOf, type Command } from "../rules/game.js";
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
  mayAdopt: boolean; // no save exists yet: the first one may come from the browser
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
 * Client -> server: `do` { seq, at, c }, `sync` {}, `adopt` { save }, `identify` { userId, username, pfp }, `depth` { m }.
 * Server -> client: `save` { save, now, why? }, `fresh` { now } (no save yet: send `adopt`), `guest` { now },
 *   `ok` { seq, sum }, `offline` {} (the save could not be read or written), `moved` {} (playing elsewhere),
 *   `board` { rows }.
 */
export class WorldRoom extends Room<{ state: WorldState }> {
  state = new WorldState();
  maxClients = ROOM_MAX_CLIENTS;
  private sessions = new Map<string, Session>();

  messages = {
    do: (client: Client, msg: { seq?: unknown; at?: unknown; c?: unknown }) => {
      const s = this.sessions.get(client.sessionId);
      // Another device took over while this one was away.
      if (!s) return client.send("moved", {});
      if (!s.game || !this.spend(s)) return;
      const { save } = s.game;
      const c = msg?.c as Command;
      if (!c || typeof c !== "object" || typeof c.do !== "string" || !Number.isInteger(msg.seq)) return this.sendSave(s, "bad");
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
    // A new account brings along what it played in the browser. Only ever once.
    adopt: (client: Client, msg: { save?: unknown }) => {
      const s = this.sessions.get(client.sessionId);
      if (!s?.mayAdopt || s.game) return;
      const now = Date.now();
      const save = readSave(msg?.save, now);
      if (!save) return client.send("fresh", { now });
      s.mayAdopt = false;
      s.game = this.listen(s, new Game(save));
      this.sendSave(s, "adopted");
      void this.write(s);
    },
    identify: (client: Client, msg: { userId?: unknown; username?: unknown; pfp?: unknown }) => void this.identify(client, msg),
    // How deep the sender is, for the heads on everybody's depth bar.
    depth: (client: Client, msg: { m?: unknown }) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof msg?.m === "number" && Number.isFinite(msg.m)) p.depth = msg.m < 0 ? -1 : Math.min(HOLE_END, msg.m);
    },
  };

  onCreate() {
    this.clock.setInterval(() => void this.board(), LEADERBOARD_EVERY_MS);
  }

  // Nothing is sent before the client's `identify`: until then it may not be listening.
  onJoin(client: Client) {
    this.state.players.set(client.sessionId, new PlayerState());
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
    await Promise.all([...this.sessions.keys()].map((id) => this.forget(id)));
  }

  private async forget(sessionId: string) {
    const s = this.sessions.get(sessionId);
    this.sessions.delete(sessionId);
    this.state.players.delete(sessionId);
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
  // The Bloxity id is reported by the client and not verified.
  private async identify(client: Client, who: { userId?: unknown; username?: unknown; pfp?: unknown }) {
    const p = this.state.players.get(client.sessionId);
    if (!p) return;
    p.username = cleanName(who.username) || p.username;
    p.pfp = cleanPfp(who.pfp);
    let userId = typeof who.userId === "string" ? who.userId.slice(0, 128) : "";
    if (userId.startsWith(GUEST_ID_PREFIX)) userId = "";
    const before = this.sessions.get(client.sessionId);
    if (before && before.userId === userId) return; // only a new name
    if (before?.lazy) await this.write(before);

    const s: Session = { id: client.sessionId, userId, game: null, mayAdopt: false, record: 0, tokens: COMMAND_BURST, tokensAt: Date.now(), writing: false, dirty: false, lazy: null };
    this.sessions.set(client.sessionId, s);
    void this.board(client);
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
      const save = doc && readSave(doc.save, now);
      if (doc && !save) throw new Error(`unreadable save of ${userId.length}-letter id`);
      if (!save) {
        s.mayAdopt = true;
        return client.send("fresh", { now });
      }
      s.record = doc!.record || 0;
      s.game = this.listen(s, new Game(save));
      this.sendSave(s, "loaded");
    } catch (err) {
      // Never play on from nothing: that would overwrite a save that exists.
      console.warn("[WorldRoom] load failed", err);
      client.send("offline", {});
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
        const doc: Omit<PlayerDoc, "_id"> = { username, save: structuredClone(s.game.save), record: s.record, session: s.id, updatedAt: new Date() };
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
