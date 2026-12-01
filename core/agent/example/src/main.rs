fn main() {
    vias_agent::run(&vias_agent::App {
        command: "notes",
        name: "notes",
        title: "notes app",
        env_prefix: "NOTES",
        version: env!("CARGO_PKG_VERSION"),
        default_url: "http://localhost:8080",
        instructions: include_str!("../instructions.md"),
        operations: vias_agent::operations!(),
        skills: vias_agent::skills!(),
    })
}
