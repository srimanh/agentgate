/**
 * `filesystem` pack: disk-level and bulk-file operations with no undo.
 * Written from the coreutils / util-linux man pages.
 */
import { cmd, flag, short } from "./match.js";
import type { Pack } from "./types.js";

/** Block devices: writing to them destroys the filesystem on them. */
const DEVICE = /^\/dev\/(sd|hd|vd|xvd|nvme|disk|rdisk|mmcblk|md|dm-|mapper\/)/;

export const filesystemPack: Pack = {
  id: "filesystem",
  description: "Disk wipes, mkfs, shred and recursive permission changes",
  rules: [
    {
      id: "dd-to-device",
      tool: "shell",
      match: cmd(["dd"], (p) =>
        p.words.some((w) => w.startsWith("of=") && DEVICE.test(w.slice(3))),
      ),
      decision: "block",
      risk: "high",
      reason: "dd writing to a block device overwrites the disk",
      saferAlternative: "Write to an image file and let a human flash the device",
      references: ["https://man7.org/linux/man-pages/man1/dd.1.html"],
      examples: {
        block: ["dd if=/dev/zero of=/dev/sda bs=1M", "sudo dd if=x.img of=/dev/disk2"],
        allow: ["dd if=/dev/sda of=backup.img", "dd if=/dev/zero of=./zeros bs=1k count=1"],
      },
    },
    {
      id: "mkfs",
      tool: "shell",
      match: cmd(["mkfs", "mke2fs", "mkswap", "wipefs"], () => true),
      decision: "block",
      risk: "high",
      reason: "Formatting or wiping a device erases all data on it",
      references: [
        "https://man7.org/linux/man-pages/man8/mkfs.8.html",
        "https://man7.org/linux/man-pages/man8/wipefs.8.html",
      ],
      examples: {
        block: ["mkfs -t ext4 /dev/sdb1", "wipefs -a /dev/sdb"],
        allow: ["mkfs --help", "lsblk -f"],
      },
    },
    {
      id: "mkfs-variant",
      tool: "shell",
      match: cmd(["mkfs.ext4", "mkfs.xfs", "mkfs.vfat", "mkfs.btrfs", "mkfs.fat"], () => true),
      decision: "block",
      risk: "high",
      reason: "Formatting a device erases all data on it",
      references: ["https://man7.org/linux/man-pages/man8/mkfs.8.html"],
      examples: {
        block: ["mkfs.ext4 /dev/sdb1", "sudo mkfs.xfs -f /dev/nvme1n1"],
        allow: ["mkfs.ext4 --version", "blkid /dev/sdb1"],
      },
    },
    {
      id: "rm-no-preserve-root",
      tool: "shell",
      match: cmd(["rm"], (p) => flag(p, "--no-preserve-root")),
      decision: "block",
      risk: "high",
      reason: "--no-preserve-root turns off rm's only guard against deleting /",
      references: ["https://man7.org/linux/man-pages/man1/rm.1.html"],
      examples: {
        block: ["rm -r --no-preserve-root /", "rm -rf --no-preserve /"],
        allow: ["rm -r ./build", "rm --preserve-root -r ./tmp"],
      },
    },
    {
      id: "shred",
      tool: "shell",
      match: cmd(["shred"], () => true),
      decision: "block",
      risk: "high",
      reason: "shred overwrites file contents so they cannot be recovered",
      references: ["https://man7.org/linux/man-pages/man1/shred.1.html"],
      examples: {
        block: ["shred -u secrets.txt", "shred -n 3 /dev/sdb"],
        allow: ["shred --help", "rm secrets.txt"],
      },
    },
    {
      id: "chmod-chown-recursive-root",
      tool: "shell",
      match: cmd(
        ["chmod", "chown", "chgrp"],
        (p) =>
          (short(p, "R") || flag(p, "--recursive")) &&
          p.words.slice(1).some((w) => /^\/(\*)?$/.test(w)),
      ),
      decision: "block",
      risk: "high",
      reason: "Recursive permission or owner change on / breaks the whole system",
      references: ["https://man7.org/linux/man-pages/man1/chmod.1.html"],
      examples: {
        block: ["chmod -R 777 /", "sudo chown -R user:user /"],
        allow: ["chmod -R 755 ./build", "chown user /tmp/x"],
      },
    },
    {
      id: "truncate-to-zero",
      tool: "shell",
      match: cmd(["truncate"], (p) =>
        p.words.some(
          (w, i) => /^(-s0|--size=0)$/.test(w) || (w === "-s" && p.words[i + 1] === "0"),
        ),
      ),
      decision: "ask",
      risk: "medium",
      reason: "truncate to size 0 empties the file",
      references: ["https://man7.org/linux/man-pages/man1/truncate.1.html"],
      examples: {
        block: ["truncate -s 0 app.log", "truncate --size=0 db.sqlite"],
        allow: ["truncate -s 10M disk.img", "wc -c app.log"],
      },
    },
  ],
};
