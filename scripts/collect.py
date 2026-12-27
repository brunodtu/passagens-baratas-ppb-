#!/usr/bin/env python3
"""Coletor de passagens baratas saindo de Presidente Prudente (PPB).

Roda sozinho no GitHub Actions (cron configurado de hora em hora), sem
nenhum agente de IA: custo de operacao em tokens = zero.

Fonte de precos: Travelpayouts/Aviasales Data API (preços em cache das
buscas de usuarios, ultimas ~48h). Exige token de afiliado proprio, lido da
variavel de ambiente TRAVELPAYOUTS_TOKEN (secret do repositorio). Sem token,
o script nao inventa preco nenhum: mantem os ultimos dados conhecidos
(seed verificado) e marca o status como "aguardando_token".

Algoritmo de oportunidade:
- Guarda historico de observacoes por rota em data/history.json.
- Linha de base da rota = mediana dos precos observados (excluindo a
  observacao avaliada), exigindo um minimo de observacoes.
- Uma tarifa vira "oportunidade" se estiver >= desconto_minimo_pct abaixo
  da mediana OU abaixo do teto absoluto da regiao do destino.
- Score ordena as oportunidades (desconto pesa mais que preco absoluto).
- Dado com mais de stale_horas e marcado como desatualizado na pagina.
"""
import json
import os
import statistics
import sys
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.json"
HISTORY_PATH = ROOT / "data" / "history.json"
DEALS_PATH = ROOT / "data" / "deals.json"
QUERIES_PATH = ROOT / "data" / "queries.json"
API_URL = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"

# Destinos por regiao para o teto absoluto (lista curta, editavel no config).
# Qualquer destino fora das listas cai no teto "resto_do_mundo".
REGIOES = {
    "brasil": set(
        "CGH GRU VCP SDU GIG BSB CNF POA CWB FLN SSA REC FOR NAT MCZ AJU JPA "
        "SLZ BEL MAO CGB CGR GYN VIX PMW THE PVH RBR MCP BVB IGU NVT JOI CXJ "
        "LDB MGF RAO UDI".split()
    ),
    "america_do_sul": set(
        "EZE AEP COR MDZ SCL LIM BOG MDE UIO GYE ASU MVD PDP LPB VVI CCS".split()
    ),
}


def load_json(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def save_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def chave_oculta(destino, ida, volta):
    return (str(destino or "").upper(), (ida or "")[:10], (volta or "")[:10] or None)


def carregar_ocultos(queries):
    return {
        chave_oculta(o.get("destino"), o.get("ida"), o.get("volta"))
        for o in (queries.get("ocultos") or [])
        if o.get("destino") and o.get("ida")
    }


def esta_oculto(ocultos, destino, ida, volta):
    return chave_oculta(destino, ida, volta) in (ocultos or set())


def regiao(destino):
    for nome, codigos in REGIOES.items():
        if destino in codigos:
            return nome
    return "resto_do_mundo"


# Destinos consultados um a um (alem da consulta aberta "qualquer destino").
# Cidades com codigo proprio (SAO, RIO, BHZ, POA...) entram porque o cache
# costuma agrupar por cidade; aeroportos entram para rotas diretas.
DESTINOS = (
    # Brasil: capitais e cidades grandes
    "SAO CGH GRU VCP RIO SDU GIG BHZ CNF BSB POA CWB FLN SSA REC FOR NAT "
    "MCZ AJU JPA SLZ BEL MAO CGB CGR GYN VIX PMW THE PVH RBR MCP BVB IGU "
    "NVT JOI CXJ LDB MGF RAO UDI BPS IOS PMW FEN "
    # America do Sul
    "EZE AEP COR MDZ BRC SCL LIM CUZ BOG MDE UIO GYE ASU MVD PDP LPB VVI "
    # America do Norte e Caribe
    "MIA MCO FLL JFK EWR BOS ORD IAD ATL DFW IAH LAX SFO LAS MEX CUN PTY "
    "PUJ SDQ HAV "
    # Europa e resto
    "LIS OPO MAD BCN CDG LHR FCO MXP AMS FRA ZRH DUB DXB DOH IST JNB CPT"
)
DESTINOS = list(dict.fromkeys(DESTINOS.split()))

# Destinos com voo direto saindo de PPB (pesquisa em 23/12/2026):
# regulares: CGH (Gol), VCP/BPS/NAT (Azul); alta temporada: MCZ (Azul);
# JPA, REC e GRU aparecem em malhas recentes/sazonais. Consultados
# mes a mes, todos os 12 meses, em toda coleta.
DESTINOS_DIRETOS = "CGH VCP BPS NAT MCZ JPA REC GRU".split()


def _get_json(token, params):
    url = API_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(
        url,
        headers={
            "X-Access-Token": token,
            "Accept-Encoding": "gzip",
            "User-Agent": "passagens-baratas-ppb (github actions)",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read()
        if resp.headers.get("Content-Encoding") == "gzip":
            import gzip

            raw = gzip.decompress(raw)
    payload = json.loads(raw.decode("utf-8"))
    if not payload.get("success"):
        raise RuntimeError(f"Travelpayouts retornou erro: {payload.get('error')}")
    return payload.get("data") or []


def _meses_a_frente(quantidade):
    hoje = datetime.now(timezone.utc).date().replace(day=1)
    meses = []
    ano, mes = hoje.year, hoje.month
    for _ in range(quantidade):
        meses.append(f"{ano:04d}-{mes:02d}")
        mes += 1
        if mes > 12:
            mes = 1
            ano += 1
    return meses


def fetch_travelpayouts(token, origem, moeda, periodos=None, ocultos=None):
    """Busca precos em cache saindo da origem.

    Consultas (so destinos com voo direto de PPB):
    1. uma consulta aberta por destino direto (qualquer data), para manter
       o historico geral da rota;
    2. uma consulta por destino direto para cada periodo (ida e volta)
       salvo em data/queries.json, usando as datas exatas (AAAA-MM-DD).
       Cards ocultos (destino + datas em "ocultos") nao sao consultados.

    Com max_periodos=10 sao no maximo 8 + 80 = 88 consultas por coleta,
    bem abaixo do limite pratico medido (~600 consultas/hora).
    Falha numa consulta nao derruba as outras.
    """
    base = {
        "origin": origem,
        "one_way": "false",
        "direct": "true",
        "unique": "false",
        "sorting": "price",
        "currency": moeda,
        "limit": "1000",
        "page": "1",
    }
    periodos = periodos or []
    ocultos = ocultos or set()
    consultas = []
    for destino in DESTINOS_DIRETOS:
        consultas.append({**base, "destination": destino})
        for periodo in periodos:
            if esta_oculto(ocultos, destino, periodo.get("ida"), periodo.get("volta")):
                continue
            consultas.append({**base, "destination": destino,
                              "departure_at": periodo["ida"],
                              "return_at": periodo["volta"]})
    agora = datetime.now(timezone.utc).isoformat()
    observacoes = []
    vistos = set()
    erros = 0
    from concurrent.futures import ThreadPoolExecutor

    def _consultar(params):
        try:
            return _get_json(token, params)
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        resultados = list(pool.map(_consultar, consultas))
    for itens in resultados:
        if itens is None:
            erros += 1
            continue
        for item in itens:
            preco = item.get("price")
            destino = item.get("destination_airport") or item.get("destination")
            ida = (item.get("departure_at") or "")[:10]
            volta = (item.get("return_at") or "")[:10] or None
            if not preco or not destino or not ida:
                continue
            chave = (destino, ida, volta, round(float(preco), 2))
            if chave in vistos:
                continue
            vistos.add(chave)
            link = item.get("link") or ""
            if link.startswith("/"):
                link = "https://www.aviasales.com" + link
            observacoes.append(
                {
                    "origem": origem,
                    "destino": destino,
                    "ida": ida,
                    "volta": volta,
                    "preco_brl": round(float(preco), 2),
                    "companhia": item.get("airline"),
                    "escalas": item.get("transfers"),
                    "fonte": "Travelpayouts/Aviasales (cache)",
                    "observado_em": agora,
                    "link": link or None,
                }
            )
    if erros == len(consultas):
        raise RuntimeError("todas as consultas a Travelpayouts falharam")
    print(f"consultas={len(consultas)} erros={erros}")
    fetch_travelpayouts.ultimas_consultas = len(consultas)
    fetch_travelpayouts.ultimos_erros = erros
    return observacoes



SERPAPI_INTERVALO_HORAS = 3  # no maximo 1 busca a cada 3h (<= 8/dia)


def serpapi_pode_consultar(history, agora):
    """Controla o orcamento da SerpApi pelo intervalo entre tentativas.

    O cron do GitHub Actions atrasa/pula execucoes, entao exigir hora cheia
    (hour % 3 == 0) deixava a fonte ao vivo quase sempre de fora. Agora faz
    no maximo uma tentativa a cada SERPAPI_INTERVALO_HORAS (8/dia, ~240/mes)
    e guarda a ultima tentativa e um contador de rotacao no history.json.
    """
    ultima = history.get("serpapi_ultima")
    if not ultima:
        return True
    try:
        dt = datetime.fromisoformat(ultima)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return True
    return (agora - dt).total_seconds() >= SERPAPI_INTERVALO_HORAS * 3600


def fetch_serpapi(chave, origem, periodos=None, ocultos=None, indice=0):
    """Preco ao vivo do Google Flights via SerpApi (plano gratis).

    Orcamento: 250 buscas/mes. A regra de quando consultar fica em
    serpapi_pode_consultar() (uma tentativa a cada 3h no maximo). A rotacao
    usa `indice` (contador salvo em history.json) para percorrer, uma por
    vez, as combinacoes periodo x destino direto. Com periodos salvos, as
    datas sao exatamente as salvas; sem periodos, usa datas variando
    (ida 20-110 dias a frente, volta 3-7 dias depois). Sem chave, nao faz nada.
    Cards ocultos (destino + datas) ficam fora da rotacao.
    """
    agora = datetime.now(timezone.utc)
    if not chave:
        return []
    periodos = periodos or []
    ocultos = ocultos or set()
    if periodos:
        alvos = [
            (p, d)
            for p in periodos
            for d in DESTINOS_DIRETOS
            if not esta_oculto(ocultos, d, p.get("ida"), p.get("volta"))
        ]
        if not alvos:
            return []
        periodo, destino = alvos[indice % len(alvos)]
        ida = date.fromisoformat(periodo["ida"])
        volta = date.fromisoformat(periodo["volta"])
        if ida < agora.date():
            return []
    else:
        destino = DESTINOS_DIRETOS[indice % len(DESTINOS_DIRETOS)]
        # Datas em rotacao: ida entre 20 e 110 dias a frente, volta 3-7 dias depois.
        dias_ida = 20 + ((agora.timetuple().tm_yday * 7 + indice) % 90)
        ida = (agora + timedelta(days=dias_ida)).date()
        volta = ida + timedelta(days=3 + indice % 5)
    params = {
        "engine": "google_flights",
        "departure_id": origem,
        "arrival_id": destino,
        "outbound_date": ida.isoformat(),
        "return_date": volta.isoformat(),
        "type": "1",          # ida e volta
        "stops": "1",         # so voo direto
        "currency": "BRL",
        "hl": "pt-br",
        "gl": "br",
        "api_key": chave,
    }
    url = "https://serpapi.com/search.json?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": "passagens-baratas-ppb"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if payload.get("error"):
        raise RuntimeError(f"SerpApi: {payload['error']}")
    observacoes = []
    for grupo in ("best_flights", "other_flights"):
        for item in payload.get(grupo) or []:
            preco = item.get("price")
            voos = item.get("flights") or []
            if not preco or len(voos) != 1:
                continue  # so direto, sem escala
            if esta_oculto(ocultos, destino, ida.isoformat(), volta.isoformat()):
                continue
            observacoes.append({
                "origem": origem,
                "destino": destino,
                "ida": ida.isoformat(),
                "volta": volta.isoformat(),
                "preco_brl": round(float(preco), 2),
                "companhia": voos[0].get("airline"),
                "escalas": 0,
                "fonte": "Google Flights ao vivo (SerpApi)",
                "observado_em": agora.isoformat(),
                "link": None,
            })
    print(f"serpapi rota={destino} ida={ida} precos={len(observacoes)}")
    return observacoes


def merge_history(history, novas, max_dias=180):
    obs = list(history.get("observacoes") or [])
    chaves = {
        (o["origem"], o["destino"], o["ida"], o.get("volta"), o["preco_brl"],
         o["observado_em"][:10])
        for o in obs
    }
    for o in novas:
        chave = (o["origem"], o["destino"], o["ida"], o.get("volta"),
                 o["preco_brl"], o["observado_em"][:10])
        if chave not in chaves:
            obs.append(o)
            chaves.add(chave)
    limite = (datetime.now(timezone.utc) - timedelta(days=max_dias)).date().isoformat()
    obs = [o for o in obs if o["observado_em"][:10] >= limite]
    obs.sort(key=lambda o: o["observado_em"])
    novo = dict(history)
    novo["observacoes"] = obs
    return novo


def google_flights_link(o):
    q = f"Voos de {o['origem']} para {o['destino']} {o['ida']}"
    if o.get("volta"):
        q += f" volta {o['volta']}"
    return "https://www.google.com/travel/flights?q=" + urllib.parse.quote(q)


def avaliar(history, config, agora, ocultos=None):
    """Aplica o algoritmo e devolve as oportunidades ordenadas por score."""
    desconto_min = config["desconto_minimo_pct"]
    min_obs = config["min_observacoes_baseline"]
    tetos = config["tetos_absolutos_brl"]
    stale_horas = config["stale_horas"]

    por_rota = {}
    for o in history["observacoes"]:
        por_rota.setdefault((o["origem"], o["destino"]), []).append(o)

    # Candidatas: observacao mais recente de cada combinacao rota+datas.
    candidatas = {}
    for o in history["observacoes"]:
        chave = (o["origem"], o["destino"], o["ida"], o.get("volta"))
        if chave not in candidatas or o["observado_em"] > candidatas[chave]["observado_em"]:
            candidatas[chave] = o

    oportunidades = []
    for o in candidatas.values():
        if o["destino"] not in DESTINOS_DIRETOS:
            continue
        if esta_oculto(ocultos, o["destino"], o["ida"], o.get("volta")):
            continue
        rota_obs = por_rota[(o["origem"], o["destino"])]
        baseline_precos = [x["preco_brl"] for x in rota_obs if x is not o]
        mediana = (
            statistics.median(baseline_precos)
            if len(baseline_precos) >= min_obs
            else None
        )
        desconto = (
            round((1 - o["preco_brl"] / mediana) * 100, 1) if mediana else None
        )
        teto = tetos[regiao(o["destino"])]
        abaixo_do_teto = o["preco_brl"] <= teto
        abaixo_da_mediana = desconto is not None and desconto >= desconto_min
        if not (abaixo_do_teto or abaixo_da_mediana):
            continue
        observado = datetime.fromisoformat(o["observado_em"])
        idade_h = (agora - observado).total_seconds() / 3600
        score = desconto or 0  # criterio do Bruno: maior desconto, independente do valor
        oportunidades.append(
            {
                **o,
                "mediana_rota_brl": round(mediana, 2) if mediana else None,
                "desconto_pct": desconto,
                "teto_regiao_brl": teto,
                "regiao": regiao(o["destino"]),
                "score": round(score, 1),
                "desatualizado": idade_h > stale_horas,
                "link": o.get("link") or google_flights_link(o),
            }
        )
    oportunidades.sort(key=lambda d: (-d["score"], d["preco_brl"]))
    return oportunidades[: config["max_oportunidades"]]


def main():
    config = load_json(CONFIG_PATH, {})
    config.setdefault("origem", "PPB")
    config.setdefault("moeda", "brl")
    config.setdefault("desconto_minimo_pct", 25)
    config.setdefault("min_observacoes_baseline", 5)
    config.setdefault(
        "tetos_absolutos_brl",
        {"brasil": 550, "america_do_sul": 1200, "resto_do_mundo": 2500},
    )
    config.setdefault("stale_horas", 48)
    config.setdefault("max_oportunidades", 30)

    history = load_json(HISTORY_PATH, {"observacoes": []})
    queries = load_json(QUERIES_PATH, {})
    periodos = queries.get("periodos") or []
    ocultos = carregar_ocultos(queries)
    agora = datetime.now(timezone.utc)
    token = os.environ.get("TRAVELPAYOUTS_TOKEN", "").strip()

    status = "aguardando_token"
    detalhe = (
        "Sem token da fonte: mostrando os últimos preços verificados "
        "(seed), sem inventar tarifa nova."
    )
    novas = []
    if token:
        try:
            novas = fetch_travelpayouts(
                token, config["origem"], config["moeda"], periodos, ocultos
            )
            status = "ok" if novas else "sem_dados_cache"
            detalhe = (
                f"{len(novas)} preços em cache recebidos da Travelpayouts "
                f"({getattr(fetch_travelpayouts, 'ultimas_consultas', 0)} consultas, "
                f"{getattr(fetch_travelpayouts, 'ultimos_erros', 0)} erros, "
                f"{len(periodos)} período(s) salvo(s))."
                if novas
                else "A fonte respondeu, mas sem preços em cache para PPB "
                "nesta rodada (cobertura de aeroporto pequeno pode ser fraca)."
            )
        except Exception as exc:  # rede/API fora: mantem ultimo dado conhecido
            status = "erro_fonte"
            detalhe = f"Falha ao consultar a fonte ({exc}); mantendo últimos dados."

    history_alterado = False
    if novas:
        history = merge_history(history, novas)
        history_alterado = True

    # Fonte ao vivo (SerpApi gratis), se a chave estiver cadastrada.
    # O cron do GitHub Actions nao e pontual: controla por intervalo (>=3h
    # desde a ultima tentativa) e rotaciona com contador salvo no historico.
    chave_serp = (os.environ.get("SERPAPI_KEY") or "").strip()
    agora_serp = datetime.now(timezone.utc)
    if chave_serp and serpapi_pode_consultar(history, agora_serp):
        seq = int(history.get("serpapi_seq") or 0)
        try:
            ao_vivo = fetch_serpapi(
                chave_serp, config["origem"], periodos, ocultos, seq
            )
            if ao_vivo:
                history = merge_history(history, ao_vivo)
                detalhe += f" + {len(ao_vivo)} preço(s) ao vivo do Google Flights."
                if status in ("aguardando_token", "sem_dados_cache"):
                    status = "ok"
        except Exception as exc:
            print(f"serpapi falhou: {exc}")
        finally:
            # Registra a tentativa mesmo se falhou, para respeitar o limite.
            history["serpapi_ultima"] = agora_serp.isoformat()
            history["serpapi_seq"] = seq + 1
            history_alterado = True

    if history_alterado:
        save_json(HISTORY_PATH, history)

    oportunidades = [o for o in avaliar(history, config, agora, ocultos)
                     if o["destino"] in DESTINOS_DIRETOS]
    # So precos abaixo da media da rota (mediana do historico, minimo de
    # 3 observacoes) ou abaixo do teto da regiao. Nada acima da media
    # aparece no site.
    por_rota = {}
    for o in history["observacoes"]:
        por_rota.setdefault((o["origem"], o["destino"]), []).append(o)
    candidatas = {}
    for o in history["observacoes"]:
        chave = (o["origem"], o["destino"], o["ida"], o.get("volta"))
        if chave not in candidatas or o["observado_em"] > candidatas[chave]["observado_em"]:
            candidatas[chave] = o
    recentes = []
    for o in candidatas.values():
        if o["destino"] not in DESTINOS_DIRETOS:
            continue
        if esta_oculto(ocultos, o["destino"], o["ida"], o.get("volta")):
            continue
        rota_obs = por_rota[(o["origem"], o["destino"])]
        baseline = [x["preco_brl"] for x in rota_obs if x is not o]
        mediana = statistics.median(baseline) if len(baseline) >= 3 else None
        teto = config["tetos_absolutos_brl"][regiao(o["destino"])]
        abaixo_media = mediana is not None and o["preco_brl"] < mediana
        if not (abaixo_media or o["preco_brl"] <= teto):
            continue
        idade_h = (agora - datetime.fromisoformat(o["observado_em"])).total_seconds() / 3600
        recentes.append({**o,
                         "mediana_rota_brl": round(mediana, 2) if mediana else None,
                         "desconto_pct": round((1 - o["preco_brl"] / mediana) * 100, 1) if mediana else None,
                         "teto_regiao_brl": teto,
                         "desatualizado": idade_h > config["stale_horas"],
                         "link": o.get("link") or google_flights_link(o)})
    recentes.sort(key=lambda d: (-(d["desconto_pct"] or 0), d["preco_brl"]))
    recentes = recentes[:30]
    ultima_obs = max(
        (o["observado_em"] for o in history["observacoes"]), default=None
    )
    save_json(
        DEALS_PATH,
        {
            "gerado_em": agora.isoformat(),
            "dados_de": ultima_obs,
            "status": status,
            "detalhe": detalhe,
            "origem": config["origem"],
            "oportunidades": oportunidades,
            "recentes": recentes,
        },
    )
    print(f"status={status} novas={len(novas)} oportunidades={len(oportunidades)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

# v2: secao de precos recentes no site
