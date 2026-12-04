# Iron Surge Multiplayer on GitHub Pages

## Hosting and initial scope

Iron Surge is hosted at its existing GitHub Pages address. The page, renderer, lobby interface, and map files are static assets. GitHub Pages serves the client. The host's browser runs the shared match simulation. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

The first version supports private co-op for 2–4 people on one existing map. The team completes shared objectives and extracts together. A player switches to spectator mode when their vehicle sinks or is destroyed. The mission fails when all players are eliminated. Players join private rooms as guests.

Tabs in the same browser join with a room code or through a tab opened by the host. Players on separate devices join through a WebRTC DataChannel. Exchanging an invitation and answer gives both browsers the information they need to establish a connection. [WebRTC specification](https://www.w3.org/TR/webrtc/) · [ICE specification](https://www.rfc-editor.org/rfc/rfc8445.html)

## Match authority and synchronization

Campaign and multiplayer use the same simulation step in `simulation.js`. The campaign runs it locally. A multiplayer host runs it at a fixed 30 Hz using all players' inputs. The host resolves movement, hits, ammunition, HP, sinking, AI, obstacle destruction, and mission completion. Clients receive the results and render smoke, debris, shadows, and LOD locally.

| Message | Contents |
| --- | --- |
| `join` and `ready` | Room code, protocol version, rules version, map ID, generator version, and file hash. Clients report readiness after building the map. |
| `input` | Sequence number, driving direction, aim, action keys, and firing state. Actions such as switching to hover mode carry an ID for deduplication. |
| `snapshot` | Simulation step, last acknowledged input, and state of relevant units and objectives. The initial cadence is 15 updates per second. |
| Events | Hit and destruction effects sent in snapshots. |

Each client immediately predicts its own tank's movement and reconciles it when the host acknowledges the input. It interpolates other vehicles between snapshots using an initial buffer of about 100 ms. Hit and ammunition state come from the host. As the WebRTC send queue grows, the connection skips snapshots before queueing them.

The map is identified by the SHA-256 hash of the agreed file bytes, the generator version, and the rules version. The first release uses a single bundled map. Custom files from the [map editor](edytor-map.md) can be added after shared validation and distribution are defined. A session starts when every client has matching versions and has marked itself ready.

## Deployment and acceptance

1. Run a shared simulation in two tabs on one computer. Compare movement, hits, destruction, and sinking against the campaign.
2. Check the WebRTC invitation and answer exchange, including the message for a failed connection.
3. Test a match across two networks and a four-player match. Cover 100–180 ms of latency, a brief disconnect, a map mismatch, and spectating after a player sinks.

## Play online on GitHub Pages

Choose **Multiplayer → Connection → Online · WebRTC**. The host selects **Create room → Generate invitation** and sends the copied text to one player. The player pastes the invitation in their menu, selects **Generate answer**, and sends the answer back. The host pastes it and selects **Connect player**. Each additional player needs a separate invitation. Once 2–4 players have joined and marked themselves ready, the host starts **Flood Zone**.

GitHub Pages serves the game, and the host's open tab keeps the match running. WebRTC uses public STUN to find a viable connection route. Some networks require a TURN relay. Closing the host's tab ends the match. [WebRTC peer connection guide](https://webrtc.org/getting-started/peer-connections)
