# Passagens baratas saindo de Presidente Prudente (PPB)

Site que mostra **só as passagens realmente baratas** saindo de Presidente
Prudente (PPB) para qualquer destino, comparando cada tarifa ao preço normal
da própria rota.

## Como funciona

- Um script Python (`scripts/collect.py`, só biblioteca padrão) roda sozinho
  no **GitHub Actions, de hora em hora**. Nenhum agente de IA participa da
  operação: **custo em tokens do Muse = zero** para manter o site no ar.
- A fonte de preços é a **Travelpayouts/Aviasales Data API** (preços em cache
  das buscas de usuários nas últimas ~48h). Não é preço ao vivo: confirme o
  valor final no link antes de comprar.
- Cada observação entra no histórico da rota (`data/history.json`, salvo de
  volta neste repositório). A linha de base é a **mediana** dos preços já
  vistos na rota.
- Os períodos (ida e volta) pesquisados ficam salvos em `data/queries.json`.
  A home tem os campos de data e o botão **Confirmar**; como o site é
  estático, a confirmação abre uma issue no GitHub e só o dono do
  repositório consegue salvar. No limite (padrão 10 períodos), o período mais
  antigo é substituído — o site avisa antes.
- Cada período salvo aparece como card em todas as rotas diretas, com botões
  para consultar o preço ao vivo no Google Flights e no Skyscanner. Quando a
  coleta encontra uma tarifa abaixo da média (ou dentro do teto), o card é
  atualizado com o preço.
- Todo card tem um botão **X**: clicou, o card some com fadeout, o grid se
  reorganiza e abre uma issue no GitHub (só o dono confirma) para tirar
  aquela combinação rota + datas da busca automática das APIs e do site.
  O período continua salvo para as outras rotas; salvar o mesmo período de
  novo restaura os cards ocultos.
- Uma tarifa vira oportunidade se estiver **25% ou mais abaixo da mediana**
  ou abaixo do teto absoluto da região (Brasil R$ 550, América do Sul
  R$ 1.200, resto do mundo R$ 2.500 — ajuste em `config.json`).
- Preço com mais de 48h aparece marcado como antigo.
- Sem token configurado, o site **não inventa preço**: mostra os últimos
  dados verificados, com a data bem visível.

## Para ativar os dados ao vivo (passo do Bruno)

1. Crie uma conta gratuita de afiliado em https://www.travelpayouts.com
2. No painel, copie o token em **Profile → API token**.
3. Neste repositório: **Settings → Secrets and variables → Actions →
   New repository secret**, nome `TRAVELPAYOUTS_TOKEN`, valor = o token.
   Nunca cole o token em chat nem no código.
4. Rode o workflow manualmente uma vez: **Actions → Coletar passagens e
   publicar site → Run workflow**. Depois ele segue de hora em hora.

> Aviso honesto: PPB é aeroporto pequeno e a fonte trabalha com cache de
> buscas de usuários, então pode vir pouca ou nenhuma tarifa em algumas
> rodadas. O site mostra esse status em vez de esconder.

## Rodar localmente

```bash
python3 scripts/collect.py          # sem token: usa o seed verificado
TRAVELPAYOUTS_TOKEN=xxx python3 scripts/collect.py
python3 -m http.server 8000         # abre o site em http://localhost:8000
```
