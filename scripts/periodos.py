#!/usr/bin/env python3
"""Salva periodos e exclui cards em data/queries.json a partir de uma issue.

Uso: variavel de ambiente ISSUE_BODY contem o corpo da issue aberta pelo site:
    /periodo ida=2027-01-23 volta=2027-01-26
    /remover destino=CGH ida=2027-03-07 volta=2027-03-14

Somente o dono do repositorio deve conseguir alterar (checado no workflow).
Regras:
- /periodo: data valida, ida a partir de hoje (fuso de Brasilia), volta >= ida;
  periodo repetido nao duplica; ao passar do limite (config.json
  max_periodos), remove o mais antigo (menor criado_em). Salvar um periodo
  restaura cards ocultos daquelas datas.
- /remover: valida as datas (podem ser passadas), grava em "ocultos" o card
  (destino + ida + volta) para sair da tela e da busca automatica; nao remove
  o periodo salvo, apenas aquela combinacao rota + datas.
Escreve resultado.md (comentario da issue) e GITHUB_OUTPUT (alterado/fechar).
"""
import json
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / "config.json"
QUERIES_PATH = ROOT / "data" / "queries.json"
RESULTADO_PATH = ROOT / "resultado.md"

PADRAO = re.compile(
    r"/periodo\s+ida=(\d{4}-\d{2}-\d{2})\s+volta=(\d{4}-\d{2}-\d{2})"
)
PADRAO_REMOVER = re.compile(
    r"/remover\s+destino=([A-Za-z]{3})\s+ida=(\d{4}-\d{2}-\d{2})"
    r"(?:\s+volta=(\d{4}-\d{2}-\d{2}))?"
)


def chave_oculta(destino, ida, volta):
    return (str(destino or "").upper(), ida or "", volta or None)


def salvar_queries(queries, limite, periodos, ocultos):
    novo = {"limite": limite, "periodos": periodos, "ocultos": ocultos}
    for chave, valor in queries.items():
        if chave not in novo:
            novo[chave] = valor
    save_json(QUERIES_PATH, novo)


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


def data_br(iso):
    try:
        return date.fromisoformat(iso).strftime("%d/%m/%Y")
    except (TypeError, ValueError):
        return iso


def set_outputs(alterado, fechar):
    alvo = os.environ.get("GITHUB_OUTPUT")
    if alvo:
        with open(alvo, "a", encoding="utf-8") as fh:
            fh.write(f"alterado={'true' if alterado else 'false'}\n")
            fh.write(f"fechar={'true' if fechar else 'false'}\n")


def terminar(mensagem, alterado=False, fechar=False):
    RESULTADO_PATH.write_text(mensagem.strip() + "\n", encoding="utf-8")
    set_outputs(alterado, fechar)
    print(mensagem)
    return 0


def main():
    config = load_json(CONFIG_PATH, {})
    limite = int(config.get("max_periodos", 10))
    queries = load_json(QUERIES_PATH, {})
    periodos = list(queries.get("periodos") or [])
    ocultos = list(queries.get("ocultos") or [])

    corpo = os.environ.get("ISSUE_BODY", "")
    autor = os.environ.get("ISSUE_AUTOR", "") or "dono"

    remocao = PADRAO_REMOVER.search(corpo or "")
    if remocao:
        destino = remocao.group(1).upper()
        ida_txt, volta_txt = remocao.group(2), remocao.group(3)
        try:
            ida = date.fromisoformat(ida_txt)
            volta = date.fromisoformat(volta_txt) if volta_txt else None
        except ValueError:
            return terminar(
                "Data invalida (use AAAA-MM-DD). Nada foi alterado.", fechar=True
            )
        if volta and volta < ida:
            return terminar(
                "A data de volta nao pode ser antes da ida. Nada foi alterado.",
                fechar=True,
            )
        alvo = chave_oculta(destino, ida_txt, volta_txt)
        if any(
            chave_oculta(o.get("destino"), o.get("ida"), o.get("volta")) == alvo
            for o in ocultos
        ):
            return terminar(
                f"O card PPB -> {destino} ja esta oculto. Nada foi alterado.",
                fechar=True,
            )
        ocultos.append(
            {
                "destino": destino,
                "ida": ida_txt,
                "volta": volta_txt,
                "ocultado_em": datetime.now(timezone.utc).isoformat(),
                "ocultado_por": autor,
            }
        )
        salvar_queries(queries, limite, periodos, ocultos)
        trecho = (
            f"{data_br(ida_txt)} a {data_br(volta_txt)}"
            if volta_txt
            else f"{data_br(ida_txt)}, so ida"
        )
        msg = (
            f"Card excluido: PPB -> {destino} ({trecho}).\n\n"
            "Ele sai da tela e a busca automatica deixa de consultar essa "
            "combinacao (destino + datas). As outras rotas continuam."
        )
        return terminar(msg, alterado=True, fechar=True)

    achado = PADRAO.search(corpo or "")
    if not achado:
        return terminar(
            "Issue sem uma linha de comando valida. Use "
            "`/periodo ida=YYYY-MM-DD volta=YYYY-MM-DD` ou "
            "`/remover destino=XXX ida=YYYY-MM-DD [volta=YYYY-MM-DD]`. "
            "Nada foi alterado."
        )

    ida_txt, volta_txt = achado.group(1), achado.group(2)
    try:
        ida = date.fromisoformat(ida_txt)
        volta = date.fromisoformat(volta_txt)
    except ValueError:
        return terminar("Data invalida (use AAAA-MM-DD). Nada foi alterado.", fechar=True)

    hoje_br = datetime.now(timezone(timedelta(hours=-3))).date()
    if ida < hoje_br:
        return terminar(
            f"A ida {data_br(ida_txt)} ja passou (hoje e {data_br(hoje_br.isoformat())}). "
            "Nada foi alterado.",
            fechar=True,
        )
    if volta < ida:
        return terminar(
            "A data de volta nao pode ser antes da ida. Nada foi alterado.",
            fechar=True,
        )

    ocultos_do_periodo = [
        o
        for o in ocultos
        if o.get("ida") == ida_txt and (o.get("volta") or None) == volta_txt
    ]
    periodo_existente = any(
        p.get("ida") == ida_txt and p.get("volta") == volta_txt for p in periodos
    )
    if periodo_existente and not ocultos_do_periodo:
        return terminar(
            f"O periodo {data_br(ida_txt)} a {data_br(volta_txt)} ja esta salvo. "
            "Nada foi alterado.",
            fechar=True,
        )

    removidos = []
    if not periodo_existente:
        periodos.append(
            {
                "ida": ida_txt,
                "volta": volta_txt,
                "criado_em": datetime.now(timezone.utc).isoformat(),
                "criado_por": autor,
            }
        )
        while len(periodos) > limite:
            mais_antigo = min(
                range(len(periodos)), key=lambda i: periodos[i].get("criado_em") or ""
            )
            removidos.append(periodos.pop(mais_antigo))

    if ocultos_do_periodo:
        ocultos = [
            o
            for o in ocultos
            if not (
                o.get("ida") == ida_txt and (o.get("volta") or None) == volta_txt
            )
        ]

    salvar_queries(queries, limite, periodos, ocultos)

    if periodo_existente:
        msg = (
            f"O periodo {data_br(ida_txt)} a {data_br(volta_txt)} ja estava salvo; "
            f"{len(ocultos_do_periodo)} card(s) oculto(s) desse periodo foram restaurados."
        )
    else:
        msg = f"Periodo salvo: {data_br(ida_txt)} a {data_br(volta_txt)}."
        if ocultos_do_periodo:
            msg += (
                f" {len(ocultos_do_periodo)} card(s) oculto(s) dessas datas "
                "foram restaurados."
            )
    for r in removidos:
        msg += (
            f"\n\nLimite de {limite} periodos atingido: o mais antigo "
            f"({data_br(r.get('ida'))} a {data_br(r.get('volta'))}) foi excluido."
        )
    msg += "\n\nA coleta foi disparada; os precos aparecem no site na proxima atualizacao."
    return terminar(msg, alterado=True, fechar=True)


if __name__ == "__main__":
    sys.exit(main())
