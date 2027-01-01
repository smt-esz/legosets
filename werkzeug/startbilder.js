// Startbilder fürs iPad: die leere App, damit beim Öffnen nichts weiß aufblitzt. Aufruf: node werkzeug/startbilder.js
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const W = path.join(__dirname, ".."), html = fs.readFileSync(W + "/index.html", "utf8");
const schrift = fs.readFileSync(W + "/schrift-bricolage.woff2").toString("base64");
(async () => {
  const b = await chromium.launch();
  fs.mkdirSync(W + "/start", { recursive: true });
  for (const [, w, h] of html.matchAll(/start\/(\d+)x(\d+)\.png/g)) {
    const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 }), quer = +w > 900;
    await p.setContent(`<style>@font-face{font-family:B;src:url(data:font/woff2;base64,${schrift});font-weight:200 800}
      body{margin:0;height:100vh;background:#F7C62F;position:relative;color:#171916}i{position:absolute;background:#F4F3EE;${quer ? "left:284px;top:24px" : "left:0;top:290px"};right:0;bottom:0}
      b{position:absolute;left:24px;top:44px;font:800 ${quer ? 46 : 36}px/1.05 B;letter-spacing:-.05em}</style><i></i><b>Kiste</b>`);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${W}/start/${w}x${h}.png` });
    await p.close();
  }
  await b.close();
})();
