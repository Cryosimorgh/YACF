// Default loopback ports for the standalone core. ProtoBus (core -> clients)
// and HostBridge (core -> host) are separate listeners; keep them in one place
// so the CLI, core, and host bridge agree.
export const PROTOBUS_PORT = 26040
export const HOSTBRIDGE_PORT = 26041
