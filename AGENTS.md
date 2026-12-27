# AGENTS.md — Passagens baratas saindo de PPB

Documento de estrutura e estado do projeto, para qualquer agente (ou humano)
continuar o trabalho sem precisar redescobrir o que já foi feito.
Atualizado em 27/12/2026.

## O que é

Site que mostra só passagens realmente baratas saindo de Presidente Prudente
(PPB), coletando preços automaticamente de hora em hora, **sem custo de
operação em tokens de IA**: quem roda é o GitHub Actions, não um agente.

- Site: https://brunodtu.github.io/passagens-baratas-ppb-/
- Encurtadores: https://is.gd/buscappb e https://v.gd/buscappb
- Repositório: `brunodtu/passagens-baratas-ppb-` (público; atenção ao hífen
  no final do nome)
- Hospedagem: GitHub Pages, publicado pelo workflow a cada coleta
- Dono: Bruno (Presidente Prudente/SP). Comunicação em pt-BR, curta e direta.

## Regras do produto (definidas pelo Bruno — não mudar sem ele pedir)

1. **Só voos diretos de PPB.** Nada de conexão, nada de Rio de Janeiro.
   Destinos diretos: `CGH VCP BPS NAT MCZ JPA REC GRU`
   (Congonhas/Gol; Campinas, Porto Seguro, Natal/Azul regulares;
   Maceió alta temporada; João Pessoa, Recife e Guarulhos sazonais).
2. **Só aparece preço abaixo da média (mediana) da rota** ou abaixo do teto
   absoluto da região (Brasil R$ 550). Preço acima da média nunca aparece.
3. **Ranking pelo maior desconto percentual, independente do valor.**
   Ex.: Porto Seguro com 40% off a R$ 900 vem antes de Congonhas com 22% a
   R$ 515.
4. **Menu lateral (☰)** com uma "página" por destino direto: clicar troca a
   seção exibida (só uma por vez), sem página longa. Links do menu em
   negrito branco, sem sublinhado; destino aberto em verde. Hash na URL
   guarda o destino (`#CGH`, `#MCZ`...).
5. Visual escuro estilo cards; desktop largo com **3 cards por linha**,
   telas médias 2, celular 1.
6. Nunca inventar tarifa. Preço antigo é marcado "preço antigo — confira".
7. Pedir confirmação do Bruno antes de ações que criem/alterem/apaguem/
   publiquem; consultas e propostas podem ir antes.

## Arquitetura

```
GitHub Actions (cron de hora em hora, minuto 17 UTC + push na main)
  └─ scripts/collect.py
       ├─ Travelpayouts/Aviasales (cache) — consulta aberta por destino +
       │  datas exatas dos períodos salvos (8 + 8 × períodos), pulando
       │  combinações ocultas (destino + datas)
       ├─ SerpApi/Google Flights (ao vivo) — até 8 buscas/dia (1 a cada
       │  3h no máximo), se houver chave; rotação por contador salvo em
       │  data/history.json (serpapi_seq / serpapi_ultima)
       ├─ atualiza data/history.json (histórico de observações)
       ├─ aplica o algoritmo → data/deals.json
       └─ commita os dados de volta no repo e publica no GitHub Pages
Navegador do visitante
  └─ index.html + assets/app.js lê data/deals.json e data/queries.json,
     monta o formulário de período (ida/volta) e o menu/seções
Formulário de período (só o dono salva)
  └─ confirmar abre issue pré-preenchida no GitHub (requer login brunodtu)
       └─ .github/workflows/periodos.yml → scripts/periodos.py
            ├─ valida e grava data/queries.json (exclui o mais antigo no limite)
            └─ comenta/fecha a issue e dispara collect.yml na hora
```

### Arquivos

| Arquivo | Papel |
|---|---|
| `index.html` | Página única; botão ☰, menu lateral, seções por destino; snippet público de verificação do Travelpayouts Drive no `<head>` |
| `assets/app.js` | Busca `data/deals.json` e `data/queries.json`, monta menu, formulário de período, cards fixos por período×rota (com botões "Ver preço ao vivo no Google Flights/Skyscanner" quando ainda sem preço), filtro de cards ocultos e exclusão com X/fadeout/reorganização do grid; troca de "página" por hash. O handler do menu é registrado **antes** da busca de dados (senão o botão fica morto) |
| `assets/style.css` | Tema escuro, grid responsivo (1/2/3 colunas), menu lateral, botão X e animação de exclusão |
| `assets/logo-buscappb.png` | Logo BuscaPPB (1200×340, PNG transparente) exibido no lugar do título textual |
| `assets/favicon.png` | Ícone da aba/atalho (256×256, PNG transparente) com a parte do aviãozinho do logo |
| `scripts/collect.py` | Coletor + algoritmo (detalhes abaixo) |
| `config.json` | Origem, moeda, desconto mínimo, tetos por região, stale |
| `data/history.json` | Histórico de preços observados (base da mediana) |
| `data/deals.json` | Saída pronta para o site (gerado a cada coleta) |
| `data/queries.json` | Períodos ida/volta salvos pela home (`limite` = `max_periodos`, padrão 10) e `ocultos` (cards excluídos: `destino`, `ida`, `volta`). O coletor consulta os 8 destinos diretos nessas datas exatas, exceto combinações ocultas |
| `scripts/periodos.py` | Lê a issue `/periodo ida=AAAA-MM-DD volta=AAAA-MM-DD` (salva/restaura período, remove o mais antigo no limite) ou `/remover destino=XXX ida=AAAA-MM-DD [volta=AAAA-MM-DD]` (grava o card em `ocultos`) e atualiza `data/queries.json` |
| `.github/workflows/collect.yml` | Cron horário, coleta, commit dos dados, deploy Pages. **Só o Bruno edita** (a integração do Muse não tem permissão em workflows) |
| `.github/workflows/periodos.yml` | Dispara em issue aberta; aceita só issues do dono (`brunodtu`), grava o período, comenta/fecha a issue e dispara `collect.yml` |
| `README.md` | Resumo público do projeto |
| `AGENTS.md` | Este documento |

Cópia de trabalho local (Muse): `~/workspace/goals/passagens-ppb-cgh-em-janeiro/hidden_files/deals-site/`

## Fontes de preço

### 1. Travelpayouts/Aviasales (cache) — ativa

- Endpoint: `api.travelpayouts.com/aviasales/v3/prices_for_dates`
- Token do Bruno no secret `TRAVELPAYOUTS_TOKEN` (nunca pedir no chat,
  nunca commitar). ID de parceiro: 828215.
- Preços são **cache** de buscas de usuários (~48h), não ao vivo.
- Cobertura de PPB é fina: 2–4 preços em cache por coleta (medido em
  23–24/12/2026). É o gargalo do projeto.
- Coleta atual (desde 24/12/2026): 8 destinos diretos × (1 consulta aberta
  + 1 consulta por período salvo em `data/queries.json`, com datas exatas
  `AAAA-MM-DD`). Sem períodos = 8 consultas; com 10 períodos = **88
  consultas/coleta**. `direct=true` e filtro final que descarta qualquer
  destino fora da lista de diretos.
- Os períodos são escolhidos na home (campos Ida/Volta + Confirmar). O botão
  abre uma issue no GitHub; só o dono (`brunodtu`) consegue salvar, issues
  de outras contas são recusadas e fechadas. Ao atingir o limite
  (`config.json` → `max_periodos`), o site avisa qual período mais antigo
  será excluído, e `scripts/periodos.py` aplica a exclusão.
- Todo card tem botão **X** (excluir): fadeout, grid reorganiza, e abre uma
  issue `/remover destino=... ida=... volta=...` (só o dono confirma). A
  combinação rota + datas entra em `queries.json` → `ocultos`: a coleta
  Travelpayouts/SerpApi pula essa combinação e o site/deals.json não exibem
  mais o card (os cards das outras rotas no mesmo período continuam). Salvar
  de novo o mesmo período via `/periodo` restaura os cards ocultos daquelas
  datas. Exclusão é por card (rota + datas), não apaga o período inteiro.
- Limite prático da API medido empiricamente: 403 consultas = 0 erros;
  991 = 391 erros; 1.383 = 783 erros. Teto perto de **~600 consultas/hora**.
  Não passar disso.

### 2. SerpApi/Google Flights (ao vivo) — ativa

- Plano grátis: 250 buscas/mês. Desenho: **até 8 buscas/dia** (~240/mês),
  uma tentativa a cada **3h no máximo** (não depende mais de hora cheia,
  porque o cron do GitHub Actions atrasa/pula). Se houver períodos salvos,
  usa as datas exatas deles; sem períodos, datas variando (ida 20–110 dias
  à frente, volta 3–7 dias depois), só voo direto (`stops=1`), moeda BRL.
  Preço real do Google Flights alimenta o histórico.
- Estado (27/12/2026): chave `SERPAPI_KEY` já cadastrada; fonte ao vivo
  funcionando (ex.: CGH 12/03→19/03/2027 R$ 536 Gol em 27/12). A rotação é
  um contador `serpapi_seq` guardado em `data/history.json`; cada tentativa
  (mesmo com erro/sem resultado) grava `serpapi_ultima` para respeitar o
  intervalo de 3h. O coletor tenta de novo se a resposta vier sem preço.
- Por que não raspar o Google Flights direto: sem API pública; navegador
  bloqueia leitura cross-origin (CORS); IP de datacenter (Actions) recebe
  CAPTCHA/bloqueio; raspar fere os termos. Não tentar.

## Algoritmo

- Histórico de observações por rota em `data/history.json` (180 dias).
- Linha de base da rota = **mediana** dos preços observados (excluindo a
  observação avaliada). Mínimo de 3 observações para exibir abaixo da média;
  5 para classificar oportunidade.
- Aparece no site: preço < mediana **ou** ≤ teto da região.
- Oportunidade: desconto ≥ `desconto_minimo_pct` (25%) ou abaixo do teto.
- Ordenação: maior `desconto_pct` primeiro, independente do preço.
- Seed inicial: mapa real PPB→CGH verificado no Google Flights em
  21/12/2026 (melhores 23–26, 28–31 e 23–27/01/2027 a R$ 515), rotulado com
  a data. É por isso que Congonhas tem histórico e as outras rotas ainda
  estão formando o delas.
- Dado com mais de 48h (`stale_horas`) ganha selo "preço antigo — confira".
- Falha de uma consulta não derruba as outras; coleta sem nenhum preço
  mantém os últimos dados bons. Runs são idempotentes.

## Operação e publicação

- O cron do GitHub Actions é `17 * * * *`, mas na prática o agendador
  entrega bem menos: em 23–27/12/2026 foram 17 execuções agendadas em ~97h
  (~4/dia, intervalos de 4 a 13h). Não é falha do repositório; é o
  comportamento do GitHub Actions. O rodapé diz "atualização automática
  periódica". Se um dia for preciso horário de verdade, usar gatilho
  externo (cron-job.org etc.) chamando `workflow_dispatch`.
- Push de arquivos do site: com Git + `gh` locais (token com escopo
  `workflow`) dá para editar os workflows (`collect.yml`/`periodos.yml`);
  a integração do Muse não edita `.github/workflows/*` (403).
- Commits feitos pelos workflows com `GITHUB_TOKEN` **não** disparam outros
  workflows; por isso `periodos.yml` chama `gh workflow run collect.yml`
  explicitamente depois de salvar `queries.json`.
- Concorrência: `collect.yml` usa grupo `pages` (`cancel-in-progress:false`)
  e `periodos.yml` usa grupo `periodos`. O push dos dados em `collect.yml`
  e em `periodos.yml` faz `git pull --rebase origin main` antes do push,
  com até 3 tentativas (evita `rejected (fetch first)` quando os dois
  fluxos rodam juntos). O deploy do Pages em `collect.yml` tem 1 retry
  após 15s para o erro transitório "No artifacts named github-pages".
- Cache do navegador já mordeu: `index.html` referencia
  `assets/style.css?v=N` e `assets/app.js?v=N`. **Ao mudar CSS/JS, subir o
  número da versão.** (`app.js` está em `v=9` e `style.css` em `v=14`
  desde 27/12/2026.)
- Verificação honesta: depois de publicar, ler o site/`deals.json` no ar e,
  em mudança de interface, testar clicando no navegador de verdade antes de
  dizer que funciona.

## Estado em 27/12/2026

- Coleta sob demanda + cron configurado para hora em hora, mas o GitHub
  Actions entrega ~4 execuções agendadas/dia (ver "Operação e publicação").
- Correções aplicadas em 27/12/2026:
  - `collect.yml`: `git pull --rebase origin main` com até 3 tentativas
    antes do `git push` dos dados (corrige os 3 `rejected (fetch first)` de
    27/12 causados por `periodos.yml` empurrar `queries.json` no meio da
    coleta) e 1 retry no `deploy-pages` após 15s (corrige as 2 falhas
    transitórias "No artifacts named github-pages" de 24 e 26/12).
  - `periodos.yml`: grupo de concorrência `periodos` + mesmo retry de
    rebase/push.
  - `collect.py`: SerpApi deixou de exigir `hour % 3 == 0`; agora faz no
    máximo 1 tentativa a cada 3h (≤8/dia) e rotaciona por contador
    (`serpapi_seq`) salvo em `data/history.json`, registrando também
    `serpapi_ultima` em tentativas sem resultado/erro.
  - `app.js` v=9: nomes de destino sem parênteses duplicados
    ("São Paulo (Congonhas) · CGH"); rodapé agora diz "atualização
    automática periódica".
- Último quadro de dados (27/12/2026 20:46 UTC): status `sem_dados_cache`
  (rodada sem cache Travelpayouts); CGH janeiro com preços antigos do seed
  (R$ 515/544, selo "preço antigo — confira"); CGH 12/03→19/03/2027 R$ 536
  Gol (ao vivo 27/12 00:55 UTC); VCP 07/03→14/03/2027 R$ 722 Azul (ao vivo
  26/12 03:08 UTC); 3 períodos salvos; 8 cards ocultos (CGH janeiro).
- O histórico ainda guarda 4 observações antigas de GIG e 4 de SDU (Rio);
  são ignoradas pelo filtro de destinos diretos e não aparecem no site.

## Estado anterior (26/12/2026)

- Coleta horária rodando (antes da mudança de períodos: 200 consultas,
  0 erros, 2 preços em cache).
- Repositório clonado localmente em `C:\Users\bcdut\BuscaPPB`, com Git +
  GitHub CLI autenticados como `brunodtu` (token com escopos repo/workflow).
- Períodos salvos (`data/queries.json`) começam vazios; a home já tem o
  formulário ida/volta e a lista, e a coleta passou a usar os períodos
  salvos (8 consultas abertas + 8 por período).
- Cada período salvo gera um card em **todas as rotas diretas** (8 cards por
  período). Sem preço qualificado, o card mostra os botões de deep link
  "Ver preço ao vivo no Google Flights" e "Ver preço ao vivo no Skyscanner";
  quando a coleta acha tarifa que passa no filtro, o mesmo card passa a
  exibir preço/desconto (o site recarrega os dados a cada 60 s).
- Períodos salvos em 24/12/2026: 07/03→14/03/2027 e 12/03→19/03/2027.
- Exclusão de card (X) publicada em 26/12/2026 (`app.js?v=8`,
  `style.css?v=12`).
- Alinhamento do site publicado em 26/12/2026: cabeçalho, formulário,
  seção, cards e rodapé compartilham a mesma borda esquerda; o espaço do
  botão ☰ só é reservado quando a margem externa da tela não basta.
- Logo BuscaPPB (anexo do Bruno) publicado em 26/12/2026 no lugar do título
  textual (`assets/logo-buscappb.png`, `style.css?v=13`).
- Título da aba agora é `BuscaPPB` e o favicon usa a parte do aviãozinho do
  logo (`assets/favicon.png`), publicado em 26/12/2026.
- Congonhas: 12 preços abaixo da média (R$ 515–662, mediana ~R$ 666).
  Campinas e Porto Seguro: 1 cada. Demais rotas: formando histórico.
- Monitoramento separado (fora deste site): PPB→CGH janeiro/2027, meta
  R$ 400 ida e volta, alerta só ≤ R$ 480, checagem 3x/dia pelo Muse.
  Melhor preço conhecido: R$ 499 (23–26/01). Não confundir os dois.

## Ideias para dinamizar (discutidas, aguardando decisão do Bruno)

1. Ampliar consultas Travelpayouts de 200 para perto de 600/hora (mais
   combinações de datas/só ida) — grátis, mas continua cache.
2. Alimentar histórico com mapas reais periódicos (gasta token do Muse).
3. SerpApi pago, se o grátis mostrar valor e ele quiser mais buscas/dia.
