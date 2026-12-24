"use strict";

const ROTAS_DIRETAS = [
  ["CGH", "Congonhas (São Paulo)"], ["VCP", "Campinas (Viracopos)"],
  ["BPS", "Porto Seguro"], ["NAT", "Natal"], ["MCZ", "Maceió"],
  ["JPA", "João Pessoa"], ["REC", "Recife"], ["GRU", "Guarulhos (São Paulo)"]
];
const NOMES = {
  CGH: "São Paulo (Congonhas)", GRU: "São Paulo (Guarulhos)",
  VCP: "Campinas", SDU: "Rio (Santos Dumont)", GIG: "Rio (Galeão)",
  BSB: "Brasília", CNF: "Belo Horizonte", POA: "Porto Alegre",
  CWB: "Curitiba", FLN: "Florianópolis", SSA: "Salvador",
  REC: "Recife", FOR: "Fortaleza", NAT: "Natal", MCZ: "Maceió",
  GYN: "Goiânia", CGR: "Campo Grande", IGU: "Foz do Iguaçu",
  BPS: "Porto Seguro", JPA: "João Pessoa", AJU: "Aracaju",
  SLZ: "São Luís", BEL: "Belém", MAO: "Manaus", VIX: "Vitória",
  EZE: "Buenos Aires", SCL: "Santiago", LIM: "Lima", BOG: "Bogotá",
  MVD: "Montevidéu", ASU: "Assunção"
};

const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBR = iso => {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};
const dataHoraBR = iso => new Date(iso).toLocaleString("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
});


// Menu lateral (hamburger): registrado ja, antes de buscar os dados.
(function () {
  const lateral = document.getElementById("menu-lateral");
  const fundo = document.getElementById("fundo-menu");
  const btnMenu = document.getElementById("btn-menu");
  const abrir = () => { lateral.hidden = false; fundo.hidden = false;
    btnMenu.setAttribute("aria-expanded", "true"); };
  const fechar = () => { lateral.hidden = true; fundo.hidden = true;
    btnMenu.setAttribute("aria-expanded", "false"); };
  btnMenu.addEventListener("click", abrir);
  document.getElementById("btn-fechar").addEventListener("click", fechar);
  fundo.addEventListener("click", fechar);
  document.getElementById("menu").addEventListener("click", e => {
    if (e.target.closest("a")) fechar();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") fechar(); });
})();

async function main() {
  const statusEl = document.getElementById("status");
  let dados;
  try {
    const resp = await fetch("data/deals.json", { cache: "no-store" });
    dados = await resp.json();
  } catch (e) {
    statusEl.textContent = "Não consegui carregar os dados agora. Tente recarregar a página.";
    statusEl.classList.add("aviso");
    return;
  }

  const quando = dados.dados_de ? `Dados de ${dataHoraBR(dados.dados_de)}.` : "";
  statusEl.textContent = `${dados.detalhe || ""} ${quando}`.trim();
  if (dados.status !== "ok") statusEl.classList.add("aviso");

  const card = (o, destaque) => {
    const destino = NOMES[o.destino] ? `${NOMES[o.destino]} (${o.destino})` : o.destino;
    let desconto = "";
    if (destaque) {
      desconto = o.desconto_pct != null
        ? `<div class="desconto">${String(o.desconto_pct).replace(".", ",")}% abaixo do normal da rota${o.mediana_rota_brl ? ` (mediana ${brl(o.mediana_rota_brl)})` : ""}</div>`
        : `<div class="desconto">Abaixo do teto da região (${brl(o.teto_regiao_brl)})</div>`;
    }
    const stale = o.desatualizado ? ` <span class="badge stale">preço antigo — confira</span>` : "";
    const escalas = o.escalas === 0 ? "direto" : (o.escalas ? `${o.escalas} escala(s)` : "");
    return `<article class="card">
      <div>
        <div class="rota">${o.origem} → ${destino}${stale}</div>
        <div class="datas">${dataBR(o.ida)}${o.volta ? ` → volta ${dataBR(o.volta)}` : " (só ida)"}${escalas ? ` · ${escalas}` : ""}${o.companhia ? ` · ${o.companhia}` : ""}</div>
        <div class="meta">Fonte: ${o.fonte} · visto em ${dataHoraBR(o.observado_em)}</div>
      </div>
      <div class="preco">
        <div class="valor">${brl(o.preco_brl)}</div>
        ${desconto}
        <a class="botao" href="${o.link}" target="_blank" rel="noopener">Ver / comprar</a>
      </div>
    </article>`;
  };

  const abaixo = (dados.recentes || [])
    .filter(o => ROTAS_DIRETAS.some(([cod]) => cod === o.destino))
    .sort((a, b) => (b.desconto_pct || 0) - (a.desconto_pct || 0));

  document.getElementById("menu").innerHTML = ROTAS_DIRETAS
    .map(([cod, nome]) => {
      const qtd = abaixo.filter(o => o.destino === cod).length;
      return `<a href="#${cod}" data-rota="${cod}">PPB → ${nome.split(" (")[0]}${qtd ? ` (${qtd})` : ""}</a>`;
    }).join("");

  document.getElementById("secoes").innerHTML = ROTAS_DIRETAS.map(([cod, nome]) => {
    const daRota = abaixo.filter(o => o.destino === cod);
    const corpo = daRota.length
      ? daRota.map(o => card(o, true)).join("")
      : `<p class="vazio">Nenhum preço abaixo da média nesta rota ainda.
         A coleta de hora em hora segue procurando.</p>`;
    return `<section class="rota-secao" id="rota-${cod}" hidden>
      <h2>✈️ Presidente Prudente → ${nome} (${cod})</h2>
      <div class="secao-lista">${corpo}</div>
    </section>`;
  }).join("");

  // Uma "pagina" por destino: mostra so a rota escolhida.
  const mostrar = cod => {
    if (!ROTAS_DIRETAS.some(([c]) => c === cod)) cod = ROTAS_DIRETAS[0][0];
    ROTAS_DIRETAS.forEach(([c]) => {
      document.getElementById(`rota-${c}`).hidden = c !== cod;
    });
    document.querySelectorAll("#menu a").forEach(a =>
      a.classList.toggle("ativa", a.dataset.rota === cod));
    window.scrollTo(0, 0);
  };
  const daHash = () => mostrar(location.hash.replace("#", "") || ROTAS_DIRETAS[0][0]);
  window.addEventListener("hashchange", daHash);
  daHash();

}

main();
