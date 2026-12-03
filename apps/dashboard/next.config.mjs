import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The playground (WEB-2) bundles the agentgate engine from source.
  transpilePackages: ["@srimanh/agentgate"],
  webpack(config, { isServer, webpack }) {
    // Engine source uses NodeNext ".js" specifiers for ".ts" files.
    config.resolve.extensionAlias = { ".js": [".ts", ".js"] };
    if (!isServer) {
      const shim = fileURLToPath(new URL("./lib/shims/node-module.ts", import.meta.url));
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:module$/, (r) => {
          r.request = shim;
        }),
      );
    }
    return config;
  },
};

export default nextConfig;
