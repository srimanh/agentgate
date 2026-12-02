/**
 * `docker` pack: prunes and volume removals that lose data.
 * Written from docs.docker.com CLI reference.
 */
import { cmd, flag, short } from "./match.js";
import type { Pack } from "./types.js";

/** `docker <obj> <verb>` or legacy `docker <verb>`; also podman. */
const docker = (pred: Parameters<typeof cmd>[1]) => cmd(["docker", "podman"], pred);
const verb = (p: { sub?: string; args: string[] }, obj: string, v: string[]): boolean =>
  p.sub === obj && v.includes(p.args[0] ?? "");

/**
 * `docker compose down -v` and `docker-compose down -v`. Compose's own globals
 * (`-f x.yml`, `-p name`) sit between `compose` and `down`, so `down` is looked
 * up among all positional words rather than at a fixed index.
 */
const composeDownVolumes = cmd(["docker-compose", "docker", "podman"], (p) => {
  const down =
    (p.words[0] === "docker-compose" && p.sub === "down") ||
    (p.sub === "compose" && p.args.includes("down"));
  return down && (short(p, "v") || flag(p, "--volumes"));
});

export const dockerPack: Pack = {
  id: "docker",
  description: "System/volume prunes and compose teardown with volumes",
  rules: [
    {
      id: "system-prune",
      tool: "shell",
      match: docker((p) => verb(p, "system", ["prune"])),
      decision: "block",
      risk: "high",
      reason: "docker system prune deletes stopped containers, images, networks and cache",
      references: ["https://docs.docker.com/reference/cli/docker/system/prune/"],
      examples: {
        block: [
          "docker system prune -a -f",
          "docker -H ssh://prod system prune --volumes",
          "docker -l debug system prune -af",
        ],
        allow: ["docker system df", "docker ps"],
      },
    },
    {
      id: "volume-remove",
      tool: "shell",
      match: docker((p) => verb(p, "volume", ["rm", "remove", "prune"])),
      decision: "block",
      risk: "high",
      reason: "Removing a volume deletes the data stored in it",
      references: ["https://docs.docker.com/reference/cli/docker/volume/rm/"],
      examples: {
        block: ["docker volume rm pgdata", "docker volume prune -f"],
        allow: ["docker volume ls", "docker volume inspect pgdata"],
      },
    },
    {
      id: "compose-down-volumes",
      tool: "shell",
      match: composeDownVolumes,
      decision: "block",
      risk: "high",
      reason: "compose down -v deletes the project's named volumes",
      references: ["https://docs.docker.com/reference/cli/docker/compose/down/"],
      examples: {
        block: [
          "docker compose down -v",
          "docker-compose down --volumes",
          "docker-compose -f x.yml down -v",
        ],
        allow: ["docker compose down", "docker compose ps"],
      },
    },
    {
      id: "image-container-prune",
      tool: "shell",
      match: docker(
        (p) =>
          verb(p, "image", ["prune"]) ||
          verb(p, "container", ["prune"]) ||
          verb(p, "builder", ["prune"]),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Prune removes images or containers in bulk",
      references: ["https://docs.docker.com/reference/cli/docker/image/prune/"],
      examples: {
        block: ["docker image prune -a", "docker container prune -f"],
        allow: ["docker image ls", "docker container ls"],
      },
    },
    {
      id: "rm-force-all",
      tool: "shell",
      match: docker(
        (p) => ["rm", "rmi"].includes(p.sub ?? "") && (short(p, "f") || flag(p, "--force")),
      ),
      decision: "ask",
      risk: "medium",
      reason: "Force-removes running containers or in-use images",
      references: ["https://docs.docker.com/reference/cli/docker/container/rm/"],
      examples: {
        block: ["docker rm -f api", "docker rmi --force app:latest"],
        allow: ["docker rm stopped-1", "docker logs api"],
      },
    },
  ],
};
