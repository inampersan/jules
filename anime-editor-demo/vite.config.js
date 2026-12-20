import { defineConfig } from "vite";

// Directory indexes need the trailing slash in Vite; redirect /animations to
// /animations/ so the gallery is reachable from either URL.
const trailingSlash = {
  name: "trailing-slash-redirect",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/animations") {
        res.writeHead(302, { Location: "/animations/" });
        res.end();
        return;
      }
      next();
    });
  },
};

export default defineConfig({ plugins: [trailingSlash] });
