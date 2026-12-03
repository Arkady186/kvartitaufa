(function () {
  document.getElementById("tabs").onclick = e => {
    const tab = e.target.dataset.tab;
    if (!tab) return;
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b === e.target));
    document.querySelectorAll("section").forEach(s => s.classList.toggle("on", s.id === tab));
    if (tab !== "video") document.querySelector("video").pause();
  };
})();
