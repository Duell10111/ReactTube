import MediaServer from "../../modules/media-server";

/**
 * Users of the loopback media server (SABR streams, offline downloads). The
 * server stops when the last one is released; stopping it drops every
 * registration, so a SABR stream ending must not take a playing download with
 * it.
 */
const leases = new Set<symbol>();

export interface MediaServerLease {
  port: number;
  release: () => Promise<void>;
}

export async function acquireMediaServer(): Promise<MediaServerLease> {
  if (!MediaServer) {
    throw new Error("The local media server is not available");
  }
  const server = MediaServer;
  const lease = Symbol("media-server");
  leases.add(lease);
  try {
    const {port} = await server.startServer();
    let released = false;
    return {
      port,
      release: async () => {
        if (released) return;
        released = true;
        leases.delete(lease);
        if (!leases.size) await server.stopServer();
      },
    };
  } catch (error) {
    leases.delete(lease);
    throw error;
  }
}
