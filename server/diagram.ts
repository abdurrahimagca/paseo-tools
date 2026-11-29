import { existsSync } from "node:fs";
import { execFile } from "node:child_process";

// A chat may mount several diagrams together. Bound concurrent browser/JVM work.
let pending = Promise.resolve();

type Format = "PlantUML" | "Mermaid";

export function renderDiagram(format: Format, source: string) {
  const result = pending.then(() => run(format, source));
  pending = result.then(() => {}, () => {});
  return result;
}

function run(format: Format, source: string) {
  const plant = format === "PlantUML";
  const input = plant && !/^\s*@start\w+/i.test(source) ? `@startuml\n${source}\n@enduml` : source;
  const args = plant ? ["-tpng", "-pipe", "-failfast2"] : ["-i", "-", "-o", "-", "-e", "png", "-q"];
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return new Promise<{ png: string; width: number; height: number }>((resolve, reject) => {
    const child = execFile(plant ? "plantuml" : "mmdc", args, {
      env: {
        PATH: process.env.PATH,
        ...(plant ? {} : {
          HOME: process.env.HOME,
          PUPPETEER_EXECUTABLE_PATH: process.env.PUPPETEER_EXECUTABLE_PATH ?? (existsSync(chrome) ? chrome : undefined),
        }),
        LANG: "en_US.UTF-8",
        PLANTUML_SECURITY_PROFILE: "SANDBOX",
        PLANTUML_LIMIT_SIZE: "4096",
        JAVA_TOOL_OPTIONS: "-Xmx256m -DPLANTUML_SECURITY_PROFILE=SANDBOX",
      },
      timeout: 15000,
      killSignal: "SIGKILL",
      maxBuffer: 2 * 1024 * 1024,
      encoding: "buffer",
    }, (error, png) => {
      if (error || png.length < 24 || !png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
        reject(new Error(error?.code === "ENOENT" ? `${format} CLI is missing on the daemon.` : `${format} could not render this diagram.`));
        return;
      }
      resolve({ png: png.toString("base64"), width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
    });
    child.stdin?.on("error", () => { /* The process callback reports rendering failures. */ });
    child.stdin?.end(input);
  });
}
