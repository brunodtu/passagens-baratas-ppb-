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
const REPO_GITHUB = "brunodtu/passagens-baratas-ppb-";

const brl = v => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const dataBR = iso => {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};
const dataHoraBR = iso => new Date(iso).toLocaleString("pt-BR", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
});
const hojeISO = () => {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};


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

// Periodos salvos (data/queries.json): formulario da home + lista.
let estadoPeriodos = { limite: 10, periodos: [] };

function renderPeriodos() {
  const lista = document.getElementById("lista-periodos");
  const contador = document.getElementById("periodos-contador");
  if (!lista || !contador) return;
  const periodos = estadoPeriodos.periodos || [];
  const limite = estadoPeriodos.limite || 10;
  contador.textContent = `${periodos.length} de ${limite}`;
  lista.innerHTML = periodos.length
    ? periodos.map(p => `<li>${dataBR(p.ida)} a ${dataBR(p.volta)}</li>`).join("")
    : `<li class="vazio-periodos">Nenhum período salvo ainda.</li>`;
}

function mostrarMsgPeriodo(texto, aviso) {
  const el = document.getElementById("msg-periodo");
  if (!el) return;
  if (!texto) { el.hidden = true; el.innerHTML = ""; return; }
  el.hidden = false;
  el.innerHTML = texto;
  el.classList.toggle("aviso", !!aviso);
}

function ligarFormularioPeriodo() {
  const form = document.getElementById("form-periodo");
  const idaEl = document.getElementById("data-ida");
  const voltaEl = document.getElementById("data-volta");
  if (!form || !idaEl || !voltaEl || form.dataset.ligado) return;
  form.dataset.ligado = "1";
  idaEl.min = hojeISO();
  idaEl.addEventListener("change", () => {
    if (idaEl.value) {
      voltaEl.min = idaEl.value;
      if (voltaEl.value && voltaEl.value < idaEl.value) voltaEl.value = "";
    }
  });

  form.addEventListener("submit", ev => {
    ev.preventDefault();
    mostrarMsgPeriodo("");
    const ida = idaEl.value;
    const volta = voltaEl.value;
    if (!ida || !volta) {
      return mostrarMsgPeriodo("Informe as datas de ida e volta.", true);
    }
    if (ida < hojeISO()) {
      return mostrarMsgPeriodo("A data de ida não pode ser no passado.", true);
    }
    if (volta < ida) {
      return mostrarMsgPeriodo("A data de volta não pode ser antes da ida.", true);
    }
    const periodos = estadoPeriodos.periodos || [];
    const limite = estadoPeriodos.limite || 10;
    if (periodos.some(p => p.ida === ida && p.volta === volta)) {
      return mostrarMsgPeriodo("Esse período já está salvo.", true);
    }
    let aviso = "";
    if (periodos.length >= limite) {
      const maisAntigo = periodos.slice().sort((a, b) =>
        String(a.criado_em || "").localeCompare(String(b.criado_em || "")))[0];
      const ok = window.confirm(
        `Limite de ${limite} períodos salvos atingido. Ao confirmar, o período mais antigo ` +
        `(${dataBR(maisAntigo.ida)} a ${dataBR(maisAntigo.volta)}) será excluído. Deseja continuar?`
      );
      if (!ok) return;
      aviso = `<br><strong>Atenção:</strong> ao salvar, o período mais antigo ` +
        `(${dataBR(maisAntigo.ida)} a ${dataBR(maisAntigo.volta)}) será excluído.`;
    }
    const titulo = `Período: ${ida} → ${volta}`;
    const corpo = `/periodo ida=${ida} volta=${volta}\n\n` +
      `Solicitado pelo formulário do site (só o dono do repositório pode salvar).`;
    const url = `https://github.com/${REPO_GITHUB}/issues/new?title=` +
      `${encodeURIComponent(titulo)}&body=${encodeURIComponent(corpo)}`;
    window.open(url, "_blank", "noopener");
    mostrarMsgPeriodo(
      `Abrindo o GitHub em outra aba. Confirme a issue (botão verde) para salvar o período; ` +
      `a lista atualiza em até 1 minuto. Se não abrir, ` +
      `<a href="${url}" target="_blank" rel="noopener">clique aqui</a>.${aviso}`,
      true
    );
  });
}

async function main() {
  const statusEl = document.getElementById("status");
  ligarFormularioPeriodo();
  let mostrarAtual = () => {};
  const aplicarHash = () => mostrarAtual(location.hash.replace("#", "") || ROTAS_DIRETAS[0][0]);
  window.addEventListener("hashchange", aplicarHash);

  let ultimoDeals = "";
  let ultimoQueries = "";
  let primeiraCarga = true;

  const renderDeals = dados => {
    const quando = dados.dados_de ? `Dados de ${dataHoraBR(dados.dados_de)}.` : "";
    statusEl.textContent = `${dados.detalhe || ""} ${quando}`.trim();
    statusEl.classList.toggle("aviso", dados.status !== "ok");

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
    mostrarAtual = cod => {
      if (!ROTAS_DIRETAS.some(([c]) => c === cod)) cod = ROTAS_DIRETAS[0][0];
      ROTAS_DIRETAS.forEach(([c]) => {
        document.getElementById(`rota-${c}`).hidden = c !== cod;
      });
      document.querySelectorAll("#menu a").forEach(a =>
        a.classList.toggle("ativa", a.dataset.rota === cod));
      window.scrollTo(0, 0);
    };
    aplicarHash();
  };

  const carregar = async () => {
    let deals = null;
    let queries = null;
    try {
      const [rd, rq] = await Promise.all([
        fetch("data/deals.json", { cache: "no-store" }),
        fetch("data/queries.json", { cache: "no-store" }).catch(() => null)
      ]);
      deals = await rd.json();
      if (rq && rq.ok) queries = await rq.json();
    } catch (e) {
      if (primeiraCarga) {
        statusEl.textContent = "Não consegui carregar os dados agora. Tente recarregar a página.";
        statusEl.classList.add("aviso");
        primeiraCarga = false;
      }
      return;
    }
    primeiraCarga = false;

    const txtDeals = JSON.stringify(deals);
    if (txtDeals !== ultimoDeals) {
      ultimoDeals = txtDeals;
      renderDeals(deals);
    }
    if (queries) {
      const txtQueries = JSON.stringify(queries);
      if (txtQueries !== ultimoQueries) {
        ultimoQueries = txtQueries;
        estadoPeriodos = queries;
        renderPeriodos();
      }
    }
  };

  await carregar();
  setInterval(carregar, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) carregar();
  });
}

main();
