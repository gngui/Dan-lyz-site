(function () {
  var WA = "596696240496";

  function waLink(text) {
    return "https://wa.me/" + WA + "?text=" + encodeURIComponent(text);
  }

  document.querySelectorAll("[data-wa]").forEach(function (link) {
    link.href = waLink(link.getAttribute("data-wa"));
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });

  var form = document.getElementById("cform");
  if (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var data = new FormData(form);
      var text = "Bonjour Danélyz,\n\nDemande : " + data.get("sujet") + "\nNom : " + data.get("nom");
      if (data.get("tel")) text += "\nTéléphone : " + data.get("tel");
      if (data.get("msg")) text += "\n\n" + data.get("msg");
      window.open(waLink(text), "_blank", "noopener");
    });
  }

  var burger = document.querySelector(".burger");
  var menu = document.getElementById("menu");
  if (burger && menu) {
    function setMenu(open) {
      menu.classList.toggle("open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      burger.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
      document.body.style.overflow = open ? "hidden" : "";
    }
    burger.addEventListener("click", function () {
      setMenu(!menu.classList.contains("open"));
    });
    menu.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setMenu(false); });
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setMenu(false);
    });
  }

  var year = document.getElementById("y");
  if (year) year.textContent = new Date().getFullYear();

  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll(".reveal").forEach(function (node) { observer.observe(node); });
  } else {
    document.querySelectorAll(".reveal").forEach(function (node) { node.classList.add("in"); });
  }
})();
