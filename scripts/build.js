const fs = require("node:fs");
const path = require("node:path");

const publicDir = path.join(__dirname, "..", "public");
fs.mkdirSync(publicDir, { recursive: true });

for (const file of ["index.html", "script.js", "styles.css"])
  fs.copyFileSync(path.join(__dirname, "..", file), path.join(publicDir, file));
