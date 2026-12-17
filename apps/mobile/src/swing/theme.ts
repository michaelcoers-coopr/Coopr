export const css = `
.sr{height:100%;flex:1;min-height:0;overflow:auto;background:#091a30;color:#fafcff;font:16px/1.44 -apple-system,BlinkMacSystemFont,Arial,sans-serif;color-scheme:dark}
.sr *{box-sizing:border-box}.sr main{padding:8px 18px 70px;max-width:620px;margin:auto;display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
.sr h1,.sr h2,.sr p{margin:0}.sr h1{font-size:clamp(29px,8vw,43px);letter-spacing:-1px;line-height:1.08}.sr h2{font-size:21px}
.sr p,.sr small{color:#cad8e5}.sr small{font-size:14px}.sr b{color:#c1fa53}.sr .eyebrow{font-weight:800;color:#c1fa53;letter-spacing:2px;font-size:12px}
.sr button,.sr input,.sr select,.sr summary,.sr .pick{width:100%;display:block;min-height:50px;border-radius:14px;background:#162e48;color:white;border:1px solid #38536b;font:inherit;padding:12px;cursor:pointer}
.sr button,.sr summary,.sr .pick{text-align:center;font-weight:700}.sr button:disabled{opacity:.5;cursor:default}
.sr .go,.sr .pick{background:#c1fa53;color:#091a30;border:0;font-weight:800}.sr button[aria-pressed=true]{border-color:#c1fa53;color:#c1fa53}
.sr .row{display:flex;gap:8px;align-items:center}.sr .row>*{min-width:0;flex:1}.sr .box{padding:16px;background:#112944;border-radius:20px;display:grid;gap:12px}
.sr input[type=range]{margin:0;accent-color:#c1fa53;padding:0}.sr input[type=file]{position:absolute;width:1px;height:1px;opacity:0;min-height:0;padding:0}
.sr .pick:focus-within{outline:3px solid white}.sr .stage{position:relative;margin:auto;max-width:100%;background:#041424;overflow:hidden;border-radius:16px}
.sr video,.sr canvas{display:block;width:100%;height:100%}.sr canvas{position:absolute;inset:0;touch-action:manipulation}
.sr figure{margin:0}.sr img{display:block;width:100%;border-radius:8px}.sr figcaption{font-size:13px;text-align:center;margin-top:5px}
.sr .hero{background:linear-gradient(155deg,#173753,#10253c);padding:22px;border-radius:22px;display:grid;gap:18px}
.sr .value{font-size:44px;line-height:1.1;font-weight:800;color:#c1fa53;font-variant-numeric:tabular-nums}
.sr table{width:100%;text-align:right;border-collapse:collapse;font-size:14px}.sr th,.sr td{padding:9px 1px;border-bottom:1px solid #38536b}.sr tr>:first-child{text-align:left}
.sr label{display:grid;gap:6px}.sr details>*+*{margin-top:12px}.sr .notice{padding:12px 14px;background:#1c3851;border-radius:12px;overflow-wrap:anywhere}
.sr .step{color:#c1fa53;font-size:23px;font-weight:800;flex:0 0 32px}.sr .art{width:100%;height:auto;max-height:210px}
.sr fieldset{display:contents}.sr ol{padding-left:20px;margin:0}.sr li{margin:6px 0}.sr a{color:#bcf9fd}

.sr .autodetect{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;font-weight:700}
.sr .autodetect input{min-height:0;flex:0 0 23px;width:23px;height:23px;margin:0;padding:0;accent-color:#c1fa53}
.sr .journal{overflow-wrap:anywhere;min-width:0}.sr .journal select{min-width:0;max-width:100%;text-overflow:ellipsis}.sr .journal.box{grid-template-columns:minmax(0,1fr)}
.sr .lab{display:grid;gap:10px;min-width:0;grid-template-columns:minmax(0,1fr)}
.sr .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.sr .pair figure>div{position:relative;height:clamp(156px,31vh,320px);display:grid;place-items:center;border-radius:14px;background:radial-gradient(#20405d,#061527);overflow:hidden}
.sr .pair img,.sr .pair svg{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;min-height:0}
.sr .lab .row{gap:4px}.sr .lab .row button{font-size:14px;padding:4px;min-height:44px}
.sr .readouts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-radius:14px;background:#162e48;padding:12px 2px;text-align:center;font-size:clamp(11px,3vw,14px);color:#c2d4e4}
.sr .readouts b{display:block;font-variant-numeric:tabular-nums;font-size:clamp(13px,3.9vw,18px)}
`;
