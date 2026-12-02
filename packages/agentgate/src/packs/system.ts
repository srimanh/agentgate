/**
 * `system` pack: commands that take the host down or cut off remote access.
 * Disk wipes and recursive chmod/chown on / live in the `filesystem` pack.
 * Written from the util-linux, systemd, iptables and ufw man pages.
 */
import { cmd, type Parsed } from "./match.js";
import type { MatchContext, Pack } from "./types.js";

/**
 * Fork bomb: a shell function that pipes a call to itself into a background
 * call (`:(){ :|:& };:`, `bomb(){ bomb|bomb& };bomb`). Read from the raw line
 * because the tokenizer has no notion of function bodies.
 */
const FORK_BOMB = /([\w:.]+)\s*\(\s*\)\s*\{[^}]*?\1\s*\|\s*\1\s*&/;
const forkBomb = ({ action }: MatchContext): boolean => FORK_BOMB.test(action.input);

/** Services whose loss locks out remote admins or kills networking. */
const CRITICAL =
  /^(sshd?|networking|network-manager|networkmanager|systemd-networkd|firewalld|docker|containerd|kubelet)(\.service)?$/i;
const STOP_VERBS = new Set(["stop", "disable", "mask", "kill"]);

/** Flush/delete-chain/policy flags: `iptables -F`, `-X`, `-P INPUT DROP`, `--flush`. */
const firewallWipe = (p: Parsed): boolean =>
  p.flags.some((f) => /^(--flush|--delete-chain|--policy)$/.test(f) || /^-[a-zA-Z]*[FXP]/.test(f));

export const systemPack: Pack = {
  id: "system",
  description: "Fork bombs, shutdowns, firewall wipes and stopping critical services",
  rules: [
    {
      id: "fork-bomb",
      tool: "shell",
      match: forkBomb,
      decision: "block",
      risk: "high",
      reason: "A fork bomb spawns processes until the machine hangs",
      references: ["https://en.wikipedia.org/wiki/Fork_bomb"],
      examples: {
        block: [":(){ :|:& };:", "bomb(){ bomb|bomb& }; bomb"],
        allow: ["f(){ echo hi; }; f", "ls | grep x &"],
      },
    },
    {
      id: "shutdown-reboot",
      tool: "shell",
      match: cmd(
        ["shutdown", "reboot", "halt", "poweroff", "init", "telinit"],
        (p) => !["init", "telinit"].includes(p.words[0]) || /^[06]$/.test(p.sub ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason: "Shuts down or reboots the machine",
      references: ["https://man7.org/linux/man-pages/man8/shutdown.8.html"],
      examples: {
        block: ["shutdown -h now", "sudo reboot", "init 0"],
        allow: ["shutdown --help", "uptime"],
      },
    },
    {
      id: "systemctl-power",
      tool: "shell",
      match: cmd(["systemctl"], (p) =>
        ["poweroff", "reboot", "halt", "kexec", "rescue", "emergency"].includes(p.sub ?? ""),
      ),
      decision: "ask",
      risk: "high",
      reason: "systemctl power actions take the host offline",
      references: ["https://man7.org/linux/man-pages/man1/systemctl.1.html"],
      examples: {
        block: ["systemctl reboot", "sudo systemctl poweroff"],
        allow: ["systemctl status", "systemctl list-units"],
      },
    },
    {
      id: "stop-critical-service",
      tool: "shell",
      match: cmd(
        ["systemctl", "service"],
        (p) =>
          (p.words[0] === "systemctl" &&
            STOP_VERBS.has(p.sub ?? "") &&
            p.args.some((a) => CRITICAL.test(a))) ||
          (p.words[0] === "service" && CRITICAL.test(p.sub ?? "") && p.args[0] === "stop"),
      ),
      decision: "ask",
      risk: "high",
      reason: "Stopping ssh or networking can lock everyone out of the host",
      references: ["https://man7.org/linux/man-pages/man1/systemctl.1.html"],
      examples: {
        block: ["systemctl stop sshd", "sudo service ssh stop", "systemctl disable --now docker"],
        allow: ["systemctl status sshd", "systemctl restart nginx"],
      },
    },
    {
      id: "firewall-disable",
      tool: "shell",
      match: cmd(
        ["iptables", "ip6tables", "nft", "ufw"],
        (p) =>
          (["iptables", "ip6tables"].includes(p.words[0]) && firewallWipe(p)) ||
          (p.words[0] === "nft" && p.sub === "flush") ||
          (p.words[0] === "ufw" && ["disable", "reset"].includes(p.sub ?? "")),
      ),
      decision: "ask",
      risk: "high",
      reason: "Flushing or disabling the firewall drops every filtering rule",
      references: [
        "https://man7.org/linux/man-pages/man8/iptables.8.html",
        "https://manpages.ubuntu.com/manpages/noble/man8/ufw.8.html",
      ],
      examples: {
        block: ["iptables -F", "ufw disable", "nft flush ruleset", "iptables -P INPUT ACCEPT"],
        allow: ["iptables -L -n", "ufw status"],
      },
    },
  ],
};
