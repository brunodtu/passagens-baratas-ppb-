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

// Nome do destino sem parenteses duplicados: "São Paulo (Congonhas) · CGH".
const nomeDestino = cod => {
  const base = NOMES[cod] ||
    (ROTAS_DIRETAS.find(([c]) => c === cod) || [])[1] || cod;
  return base.includes(`(${cod})`) ? base : `${base} · ${cod}`;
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
const hojeISO = () => {
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// Deep link do Google Flights pelo parametro `tfs` (protobuf em base64url).
// O antigo `q=Voos de ...` nao preenchia destino e datas de forma confiavel.
const _varint = n => {
  const out = [];
  while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return out;
};
const _campoInt = (campo, valor) => [..._varint(campo << 3), ..._varint(valor)];
const _campoBytes = (campo, dados) => {
  const d = typeof dados === "string" ? Array.from(new TextEncoder().encode(dados)) : dados;
  return [..._varint((campo << 3) | 2), ..._varint(d.length), ...d];
};
const _pernaVoo = (data, origem, destino) => [
  ..._campoBytes(2, data),
  ..._campoBytes(13, _campoBytes(2, origem)),
  ..._campoBytes(14, _campoBytes(2, destino))
];
const googleFlightsLink = (origem, destino, ida, volta) => {
  const pernas = [_pernaVoo(ida, origem, destino)];
  if (volta) pernas.push(_pernaVoo(volta, destino, origem));
  const bytes = [
    ..._campoInt(1, 28),
    ..._campoInt(2, 2),
    ...pernas.flatMap(p => _campoBytes(3, p)),
    ..._campoInt(8, 1),              // 1 adulto
    ..._campoInt(9, 1),              // economica
    ..._campoInt(14, 1),
    ..._campoInt(19, volta ? 1 : 2)  // 1 = ida e volta, 2 = so ida
  ];
  let bin = "";
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  const tfs = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `https://www.google.com/travel/flights/search?tfs=${tfs}&hl=pt-BR&gl=BR&curr=BRL`;
};
const skyscannerLink = (origem, destino, ida, volta) => {
  const d = iso => iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);
  const trechoVolta = volta ? `${d(volta)}/` : "";
  const idaEVolta = volta ? "&rtn=1" : "";
  return `https://www.skyscanner.com.br/transport/flights/${origem.toLowerCase()}/` +
    `${destino.toLowerCase()}/${d(ida)}/${trechoVolta}` +
    `?adults=1&cabinclass=economy&preferdirects=true${idaEVolta}`;
};
const botoesAoVivo = (origem, destino, ida, volta) =>
  `<div class="botoes-live">` +
  `<a class="botao" href="${googleFlightsLink(origem, destino, ida, volta)}" ` +
  `target="_blank" rel="noopener">Ver preço ao vivo no Google Flights</a>` +
  `<a class="botao skyscanner" href="${skyscannerLink(origem, destino, ida, volta)}" ` +
  `target="_blank" rel="noopener">Ver preço ao vivo no Skyscanner</a>` +
  `</div>`;
const BTN_EXCLUIR_CARD =
  `<button type="button" class="btn-deletar-card" aria-label="Excluir card" ` +
  `title="Excluir card da tela e da busca automática">✕</button>`;
const attrsCard = (destino, ida, volta) =>
  `data-destino="${destino}" data-ida="${ida}" data-volta="${volta || ""}"`;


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
let estadoPeriodos = { limite: 10, periodos: [], ocultos: [] };

const chaveCard = (destino, ida, volta) =>
  `${String(destino || "").toUpperCase()}|${ida || ""}|${volta || ""}`;
const estaOculto = (destino, ida, volta) => {
  const alvo = chaveCard(destino, ida, volta);
  return (estadoPeriodos.ocultos || []).some(o => chaveCard(o.destino, o.ida, o.volta) === alvo);
};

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

function atualizarContagemMenu() {
  ROTAS_DIRETAS.forEach(([cod]) => {
    const secao = document.getElementById(`rota-${cod}`);
    const link = document.querySelector(`#menu a[data-rota="${cod}"]`);
    if (!secao || !link) return;
    const qtd = secao.querySelectorAll(".secao-lista .card").length;
    const rotulo = link.dataset.rotulo || link.textContent.replace(/\s*\(\d+\)\s*$/, "");
    link.dataset.rotulo = rotulo;
    link.textContent = rotulo + (qtd ? ` (${qtd})` : "");
  });
}

function ligarExclusaoCards() {
  const secoes = document.getElementById("secoes");
  if (!secoes || secoes.dataset.exclusaoLigada) return;
  secoes.dataset.exclusaoLigada = "1";
  secoes.addEventListener("click", ev => {
    const btn = ev.target.closest(".btn-deletar-card");
    if (!btn) return;
    const card = btn.closest(".card");
    if (!card || card.classList.contains("removendo")) return;
    const destino = card.dataset.destino;
    const ida = card.dataset.ida;
    const volta = card.dataset.volta || null;
    if (!destino || !ida) return;

    if (!Array.isArray(estadoPeriodos.ocultos)) estadoPeriodos.ocultos = [];
    if (!estaOculto(destino, ida, volta)) {
      estadoPeriodos.ocultos.push({
        destino, ida, volta, ocultado_em: new Date().toISOString()
      });
    }

    const trecho = volta ? `${dataBR(ida)} a ${dataBR(volta)}` : `${dataBR(ida)} (só ida)`;
    const titulo = `Remover card: PPB → ${destino} (${trecho})`;
    const corpo = `/remover destino=${destino} ida=${ida}` +
      `${volta ? ` volta=${volta}` : ""}\n\n` +
      `Solicitado pelo site (só o dono do repositório pode excluir o card).`;
    const url = `https://github.com/${REPO_GITHUB}/issues/new?title=` +
      `${encodeURIComponent(titulo)}&body=${encodeURIComponent(corpo)}`;
    window.open(url, "_blank", "noopener");
    mostrarMsgPeriodo(
      `Card removido da tela. Abrindo o GitHub em outra aba: confirme a issue ` +
      `(botão verde) para tirar de vez da busca automática. Se cancelar, o card ` +
      `volta ao recarregar. <a href="${url}" target="_blank" rel="noopener">Se não abrir, clique aqui.</a>`,
      true
    );

    const lista = card.closest(".secao-lista");
    const irmaos = lista
      ? Array.from(lista.querySelectorAll(".card")).filter(c => c !== card)
      : [];
    const antes = new Map(irmaos.map(c => [c, c.getBoundingClientRect()]));
    const semAnimacao = !!(window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    card.classList.add("removendo");
    let finalizado = false;
    const finalizar = () => {
      if (finalizado) return;
      finalizado = true;
      card.remove();
      if (lista) {
        const restantes = Array.from(lista.querySelectorAll(".card"));
        if (!restantes.length && !lista.querySelector(".vazio")) {
          const vazio = document.createElement("p");
          vazio.className = "vazio";
          vazio.textContent = "Nenhum preço abaixo da média nesta rota ainda. " +
            "A coleta de hora em hora segue procurando.";
          lista.appendChild(vazio);
        }
        if (!semAnimacao) {
          restantes.forEach(c => {
            const a = antes.get(c);
            if (!a) return;
            const d = c.getBoundingClientRect();
            const dx = a.left - d.left;
            const dy = a.top - d.top;
            if (dx || dy) {
              c.animate(
                [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }],
                { duration: 260, easing: "ease-out" }
              );
            }
          });
        }
      }
      atualizarContagemMenu();
    };
    if (semAnimacao) {
      finalizar();
    } else {
      card.addEventListener("transitionend", finalizar, { once: true });
      setTimeout(finalizar, 350);
    }
  });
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
    const periodoJaSalvo = periodos.some(p => p.ida === ida && p.volta === volta);
    const temOcultosNoPeriodo = (estadoPeriodos.ocultos || []).some(o =>
      o.ida === ida && String(o.volta || "") === volta);
    if (periodoJaSalvo && !temOcultosNoPeriodo) {
      return mostrarMsgPeriodo("Esse período já está salvo.", true);
    }
    const limite = estadoPeriodos.limite || 10;
    let aviso = "";
    if (!periodoJaSalvo && periodos.length >= limite) {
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
  ligarExclusaoCards();
  let mostrarAtual = () => {};
  const aplicarHash = () => mostrarAtual(location.hash.replace("#", "") || ROTAS_DIRETAS[0][0]);
  window.addEventListener("hashchange", aplicarHash);

  let ultimoDeals = "";
  let ultimoDealsObj = null;
  let ultimoQueries = "";
  let primeiraCarga = true;

  const renderDeals = dados => {
    const quando = dados.dados_de ? `Dados de ${dataHoraBR(dados.dados_de)}.` : "";
    statusEl.textContent = `${dados.detalhe || ""} ${quando}`.trim();
    statusEl.classList.toggle("aviso", dados.status !== "ok");

    const card = (o, destaque) => {
      const destino = nomeDestino(o.destino);
      let desconto = "";
      if (destaque) {
        desconto = o.desconto_pct != null
          ? `<div class="desconto">${String(o.desconto_pct).replace(".", ",")}% abaixo do normal da rota${o.mediana_rota_brl ? ` (mediana ${brl(o.mediana_rota_brl)})` : ""}</div>`
          : `<div class="desconto">Abaixo do teto da região (${brl(o.teto_regiao_brl)})</div>`;
      }
      const stale = o.desatualizado ? ` <span class="badge stale">preço antigo — confira</span>` : "";
      const escalas = o.escalas === 0 ? "direto" : (o.escalas ? `${o.escalas} escala(s)` : "");
      return `<article class="card" ${attrsCard(o.destino, o.ida, o.volta)}>
        ${BTN_EXCLUIR_CARD}
        <div>
          <div class="rota">${o.origem} → ${destino}${stale}</div>
          <div class="datas">${dataBR(o.ida)}${o.volta ? ` → volta ${dataBR(o.volta)}` : " (só ida)"}${escalas ? ` · ${escalas}` : ""}${o.companhia ? ` · ${o.companhia}` : ""}</div>
          <div class="meta">Fonte: ${o.fonte} · visto em ${dataHoraBR(o.observado_em)}</div>
          ${botoesAoVivo(o.origem, o.destino, o.ida, o.volta)}
        </div>
        <div class="preco">
          <div class="valor">${brl(o.preco_brl)}</div>
          ${desconto}
        </div>
      </article>`;
    };

    const abaixo = (dados.recentes || [])
      .filter(o => ROTAS_DIRETAS.some(([cod]) => cod === o.destino))
      .filter(o => !estaOculto(o.destino, o.ida, o.volta))
      .sort((a, b) => (b.desconto_pct || 0) - (a.desconto_pct || 0));

    const periodos = estadoPeriodos.periodos || [];
    const achados = new Map();
    abaixo.forEach(o => achados.set(`${o.destino}|${o.ida}|${o.volta || ""}`, o));

    // Card fixo para cada periodo pesquisado, em todas as rotas diretas.
    // Quando a API acha uma tarifa que passa no filtro, o card vira card de preco.
    const cardPeriodo = (cod, nome, periodo, o) => {
      const destino = nomeDestino(cod);
      const botoes = botoesAoVivo("PPB", cod, periodo.ida, periodo.volta);
      const attrs = attrsCard(cod, periodo.ida, periodo.volta);
      if (!o) {
        return `<article class="card card-periodo sem-preco" ${attrs}>
          ${BTN_EXCLUIR_CARD}
          <div>
            <div class="rota">PPB → ${destino} <span class="badge periodo">período pesquisado</span></div>
            <div class="datas">${dataBR(periodo.ida)} → volta ${dataBR(periodo.volta)} · direto</div>
            <div class="meta">Ainda sem preço abaixo da média para este período — a coleta automática segue procurando. Consulte ao vivo:</div>
            ${botoes}
          </div>
        </article>`;
      }
      const stale = o.desatualizado ? ` <span class="badge stale">preço antigo — confira</span>` : "";
      const desconto = o.desconto_pct != null
        ? `<div class="desconto">${String(o.desconto_pct).replace(".", ",")}% abaixo do normal da rota${o.mediana_rota_brl ? ` (mediana ${brl(o.mediana_rota_brl)})` : ""}</div>`
        : `<div class="desconto">Abaixo do teto da região (${brl(o.teto_regiao_brl)})</div>`;
      return `<article class="card card-periodo" ${attrs}>
        ${BTN_EXCLUIR_CARD}
        <div>
          <div class="rota">PPB → ${destino}${stale}</div>
          <div class="datas">${dataBR(periodo.ida)} → volta ${dataBR(periodo.volta)} · direto${o.companhia ? ` · ${o.companhia}` : ""}</div>
          <div class="meta">Fonte: ${o.fonte} · visto em ${dataHoraBR(o.observado_em)}</div>
          ${botoes}
        </div>
        <div class="preco">
          <div class="valor">${brl(o.preco_brl)}</div>
          ${desconto}
        </div>
      </article>`;
    };

    document.getElementById("menu").innerHTML = ROTAS_DIRETAS
      .map(([cod, nome]) => {
        const periodosVisiveis = periodos.filter(p => !estaOculto(cod, p.ida, p.volta));
        const qtd = abaixo.filter(o => o.destino === cod).length +
          periodosVisiveis.filter(p => !achados.has(`${cod}|${p.ida}|${p.volta || ""}`)).length;
        const rotulo = `PPB → ${nome.split(" (")[0]}`;
        return `<a href="#${cod}" data-rota="${cod}" data-rotulo="${rotulo}">${rotulo}${qtd ? ` (${qtd})` : ""}</a>`;
      }).join("");

    document.getElementById("secoes").innerHTML = ROTAS_DIRETAS.map(([cod, nome]) => {
      const daRota = abaixo.filter(o => o.destino === cod);
      const periodosVisiveis = periodos.filter(p => !estaOculto(cod, p.ida, p.volta));
      const chavesPeriodos = new Set(periodosVisiveis.map(p => `${cod}|${p.ida}|${p.volta || ""}`));
      const cardsPeriodos = periodosVisiveis.map(p =>
        cardPeriodo(cod, nome, p, achados.get(`${cod}|${p.ida}|${p.volta || ""}`) || null)).join("");
      const outros = daRota
        .filter(o => !chavesPeriodos.has(`${o.destino}|${o.ida}|${o.volta || ""}`))
        .map(o => card(o, true)).join("");
      const corpo = cardsPeriodos + outros;
      const conteudo = corpo || `<p class="vazio">Nenhum preço abaixo da média nesta rota ainda.
           A coleta de hora em hora segue procurando.</p>`;
      return `<section class="rota-secao" id="rota-${cod}" hidden>
        <h2>✈️ Presidente Prudente → ${nomeDestino(cod)}</h2>
        <div class="secao-lista">${conteudo}</div>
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
    const mudouDeals = txtDeals !== ultimoDeals;
    let mudouQueries = false;
    if (mudouDeals) {
      ultimoDeals = txtDeals;
      ultimoDealsObj = deals;
    }
    if (queries) {
      const txtQueries = JSON.stringify(queries);
      if (txtQueries !== ultimoQueries) {
        ultimoQueries = txtQueries;
        estadoPeriodos = {
          ...queries,
          ocultos: Array.isArray(queries.ocultos) ? queries.ocultos : []
        };
        mudouQueries = true;
        renderPeriodos();
      }
    }
    if (mudouDeals || (mudouQueries && ultimoDealsObj)) {
      renderDeals(ultimoDealsObj || deals);
    }
  };

  await carregar();
  setInterval(carregar, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) carregar();
  });
}

main();
