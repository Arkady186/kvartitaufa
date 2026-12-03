(function () {
  const scenes = {};
  for (const [id, s] of Object.entries(SCENES)) {
    scenes[id] = {
      type: "equirectangular",
      panorama: "pano/" + id + ".jpg",
      yaw: s.yaw, pitch: s.pitch,
      hotSpots: s.links.map(l => ({
        yaw: l.yaw, pitch: l.pitch, cssClass: "door",
        createTooltipFunc: (el, text) => { const t = document.createElement("span"); t.textContent = text; el.appendChild(t); },
        createTooltipArgs: l.text,
        clickHandlerFunc: () => walk(l)
      }))
    };
  }
  // «шаг вперёд»: поворот к проходу, приближение и переход в следующую точку
  let moving = false;
  function walk(l) {
    if (moving) return;
    moving = true;
    viewer.lookAt(l.pitch / 2, l.yaw, 55, 800, () => {
      viewer.loadScene(l.to, SCENES[l.to].pitch, SCENES[l.to].yaw, 100);
      moving = false;
    });
  }
  const viewer = pannellum.viewer("pano", {
    default: { firstScene: "corridor", autoLoad: true, hfov: 100, maxHfov: 115, minHfov: 45,
               sceneFadeDuration: 700, compass: false },
    scenes,
    strings: { loadingLabel: "Загрузка…" }
  });
  const rooms = document.getElementById("rooms");
  for (const [id, s] of Object.entries(SCENES)) {
    const b = document.createElement("button");
    b.textContent = s.title; b.dataset.id = id;
    b.onclick = () => viewer.loadScene(id, s.pitch, s.yaw);
    rooms.appendChild(b);
  }
  const mark = id => rooms.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.id === id));
  viewer.on("scenechange", mark);
  mark("corridor");
  document.getElementById("tabs").onclick = e => {
    const tab = e.target.dataset.tab;
    if (!tab) return;
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b === e.target));
    document.querySelectorAll("section").forEach(s => s.classList.toggle("on", s.id === tab));
    if (tab !== "video") document.querySelector("video").pause();
    if (tab === "tour") viewer.resize();
  };
})();
