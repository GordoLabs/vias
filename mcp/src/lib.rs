//! The builder's MCP server, `vias mcp`: answers questions about one
//! repository of the platform stack, and runs its checks. It is compiled into
//! the `vias` binary (`checks/Cargo.toml`); `serve_stdio` is its public surface.

mod internal;
mod server;

pub use server::serve_stdio;
