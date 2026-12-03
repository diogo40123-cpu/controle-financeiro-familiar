# Finanças da Família

Controle financeiro familiar para um casal (Titular e Cônjuge). Moeda em real, interface em português do Brasil e datas no formato DD/MM/AAAA.

> Ferramenta de organização. Não substitui um consultor financeiro e não é recomendação de investimento.

**Tecnologia:**
- Frontend: React 19, TypeScript, Tailwind 4, Vite 8 e Recharts.
- Backend: Supabase (PostgreSQL com Row Level Security, Auth e Storage).
- O app pode ser instalado no celular (PWA) e funciona offline.

---

## O que o app faz

| Área | Recursos |
|---|---|
| **Acesso** | <ul><li>Login dos dois, com senha guardada como hash bcrypt.</li><li>Recuperação de senha.</li><li>Bloqueio crescente depois de 5 erros.</li><li>Sessão que expira por inatividade.</li><li>PIN e biometria no aparelho.</li><li>Visões Minha / Cônjuge / Família.</li><li>Privacidade dos gastos pessoais, aplicada no banco.</li><li>Histórico de quem criou, editou ou excluiu cada coisa.</li></ul> |
| **Lançamentos** | <ul><li>Botão "+" (valor → categoria → dono → pronto).</li><li>Formulário completo com comprovante (foto ou PDF).</li><li>Recorrentes que vocês só confirmam.</li><li>Busca, filtros e duplicar.</li><li>Fila offline.</li></ul> |
| **Rendas** | <ul><li>Salário bruto, descontos e líquido.</li><li>Outras entradas.</li><li>Quanto cada um contribui (%).</li></ul> |
| **Despesas** | <ul><li>Módulos Casa, Veículo, Saúde, Pessoais, Assinaturas, Filhos, Pet e Outros.</li><li>Casa: consumo de luz (kWh) e água (m³).</li><li>Veículo: km/l, custo por km e lembretes de manutenção.</li><li>Saúde: reembolsos e dedutíveis no IR.</li><li>Assinaturas: "uso de verdade?".</li></ul> |
| **Cartões** | <ul><li>Cada compra cai na fatura certa (no dia do fechamento, vai para a próxima).</li><li>Parcelas "3/10" e faturas futuras.</li><li>Limite usado e disponível, com alertas em 70% e perto do vencimento.</li><li>Importação de CSV e OFX.</li></ul> |
| **Contas e orçamento** | <ul><li>Calendário de vencimentos.</li><li>Orçamento por categoria, com alertas em 80% e 100%.</li></ul> |
| **Relatórios** | <ul><li>Mês a mês.</li><li>Comparação com o mês anterior e com o mesmo mês do ano anterior.</li><li>Ano a ano.</li><li>Rosca por categoria, com detalhamento.</li><li>Evolução de categorias.</li><li>Titular x Cônjuge x Família.</li><li>Consumo de luz e água.</li><li>Todo gráfico tem a opção "Ver tabela".</li></ul> |
| **Investimentos** | <ul><li>Renda fixa, Tesouro, fundos, previdência, ações, FIIs, ETFs, BDRs, exterior (US$) e cripto.</li><li>Preço médio e proventos.</li><li>Rentabilidade x CDI, IPCA e Ibovespa.</li><li>Vencimentos e aportes por mês.</li><li>Relatório para o IR.</li><li>Evolução do patrimônio.</li></ul> |
| **Objetivos** | <ul><li>Quanto guardar por mês para chegar no prazo.</li><li>Previsão de quando a meta será atingida no ritmo atual.</li><li>Comemoração ao bater a meta.</li></ul> |
| **Projeções** | <ul><li>Três cenários, com valores nominais e reais.</li><li>Prazos: fim do ano, ano que vem, 5, 10, 20 anos e personalizado.</li><li>Simulador "e se?".</li><li>Fluxo de caixa de 12 meses.</li></ul> |
| **Saúde financeira** | <ul><li>Nota de 0 a 100 e o que pesou nela.</li><li>Categorias que mais cresceram.</li><li>Alertas automáticos (luz, assinaturas, delivery, cobrança em duplicidade, gastos fixos).</li><li>Regra 50/30/20.</li><li>Plano de corte simulado.</li><li>Dicas por categoria.</li><li>Resumo do mês.</li></ul> |
| **Exportar** | <ul><li>Aba própria para exportar tudo em **Excel (.xlsx)**, **Word (.docx)** e **PDF**.</li><li>Você escolhe o período e as seções: resumo, categorias, lançamentos, rendas, cartões, contas, orçamentos, investimentos, objetivos e saúde financeira.</li><li>Respeita a visão Minha/Cônjuge/Família.</li></ul> |
| **Dados** | <ul><li>CSV do mês em Lançamentos.</li><li>Impressão ou PDF de qualquer tela.</li><li>Backup e restauração em JSON.</li><li>Backup automático diário no banco.</li><li>Notificações.</li><li>Primeiro acesso guiado.</li></ul> |

Nenhuma taxa de mercado (CDI, Selic, IPCA) fica fixa no código:
- elas vêm do Banco Central, da AwesomeAPI (dólar), da brapi (B3 e Ibovespa) ou da CoinGecko (cripto);
- podem ser digitadas à mão;
- a data da última atualização aparece sempre.

---

## Uso no dia a dia (no Mac)

- Dê dois cliques em **"Finanças da Família"** na área de trabalho. O app abre numa janela própria.
- Na primeira entrada, cada um passa pelo **primeiro acesso guiado**: rendas, contas fixas, cartões e veículos.
- Para criar novos links de definição de senha: `npm run links:senha -- email1 email2`.
- Para baixar o backup automático mais recente: `npm run backup:baixar` (vai para a pasta `backups/`, fora do git).

---

## Instalação do zero

```bash
brew install node@22 supabase/tap/supabase
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
npm install
bash scripts/provisionar-supabase.sh   # cria o projeto, o .env.local, as tabelas e a família de teste
npm run setup:familia                  # cria a família real (pergunta nomes, e-mails e senhas)
npm run dev                            # http://localhost:5173
```

Para aplicar novas migrations no banco: `npm run db:push`.

---

## Publicado

- **Endereço:** https://financas-ornelas.vercel.app (Vercel, projeto `financas-familia`).
- **Deploy automático:** cada `git push` para a branch `main` atualiza o site.
- Testes contra o site publicado: `E2E_BASE_URL=https://financas-ornelas.vercel.app npm run test:e2e`.

## Publicar do zero (outra conta ou outro projeto)

O código está no GitHub (repositório privado). Os passos usam a **Vercel** (grátis):

1. Entre em <https://vercel.com> com a conta do GitHub. Clique em **Add New → Project** e escolha `controle-financeiro-familiar`.
2. Em **Environment Variables**, cadastre **só** estas duas (são públicas por natureza):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   **Nunca** coloque a `SUPABASE_SERVICE_ROLE_KEY` nem a senha do banco na Vercel.
3. Clique em **Deploy**. O `vercel.json` já configura:
   - as rotas do app;
   - os cabeçalhos de segurança: HTTPS obrigatório (HSTS), CSP, anti-clickjacking etc. A CSP foi testada com todas as telas.
4. No Supabase, em **Authentication → URL Configuration**:
   - em Site URL, coloque o endereço da Vercel (ex.: `https://financas-familia.vercel.app`);
   - em Redirect URLs, adicione `https://SEU-ENDERECO/nova-senha`.
5. No celular, abra o endereço e use **"Adicionar à tela de início"**. O app passa a funcionar como aplicativo, inclusive sem internet.

---

## Testes

| Comando | O que testa |
|---|---|
| `npm test` | Regras e cálculos: R$, faturas, parcelas, CSV/OFX, km/l, relatórios, investimentos, metas, projeções, assistente e exportação |
| `npm run testar:seguranca` | Segurança no Supabase real: privacidade, isolamento entre famílias, cartões, comprovantes, backups e restauração |
| `npm run test:e2e` | O app no navegador (computador e celular), com a família de teste recriada do zero a cada rodada |
| `npm run test:tudo` | Os três em sequência |

Os testes usam **só** as contas de teste (`titular.demo@example.com` e `conjuge.demo@example.com`) e nunca tocam na família real.

---

## Segurança e privacidade

- **Senhas:** o Supabase Auth guarda só o hash bcrypt.
  - Mínimo de 8 caracteres, com letras e números.
  - Cadastro aberto desligado: só pelo script.
- **Força bruta:**
  - limites de tentativas no servidor;
  - bloqueio crescente no app;
  - PIN local que encerra a sessão depois de 5 erros.
- **Acesso aos dados:** RLS em todas as tabelas. Cada pessoa só acessa a própria família.
  - Gastos e investimentos ocultos pelo cônjuge não aparecem nem no histórico. Entram nos totais da família só como soma.
  - Tudo isso é verificado no próprio banco, não só na tela.
- **Cartões:** só os 4 últimos dígitos (o banco recusa mais que isso). Nunca CVV nem senhas.
- **Comprovantes:** em armazenamento privado. Abrem por links temporários de 2 minutos.
- **Backups:**
  - automático diário, mantido por 14 dias, acessível só ao administrador;
  - manual em JSON, com o que o usuário pode ver;
  - a restauração roda numa transação: se algo falhar, nada muda.
- **Dados no aparelho:** o cache para uso offline é separado por usuário e apagado ao sair ou ao trocar de usuário.
- **Criptografia:**
  - os dados vão sempre por HTTPS;
  - o banco do Supabase fica em disco criptografado (AES-256);
  - **não** há criptografia campo a campo das observações. Com ela, o banco não conseguiria somar, filtrar nem montar os relatórios, e a proteção extra seria pequena diante da RLS mais o disco criptografado. Essa foi uma decisão consciente.
- **Para reforçar mais (opcional):**
  - captcha no login (Cloudflare Turnstile, em Supabase → Auth → Bot protection);
  - verificação de senhas vazadas (plano Pro do Supabase).

---

## Limitações conhecidas

- **Notificações** aparecem com o app aberto ou instalado. Avisar com o app totalmente fechado exigiria um servidor de push.
- **Cotações:**
  - ações, FIIs, ETFs e BDRs da B3, e cripto, são automáticas:
    - com a tela de Investimentos aberta, cripto atualiza em tempo real (Binance) e a B3 a cada 1 min no pregão (brapi; dados grátis com atraso de até ~15 min);
    - com o app fechado, o servidor atualiza tudo a cada 15 min (pg_cron + pg_net);
    - mudanças só de preço não entram no Histórico;
  - Ibovespa precisa do token grátis da brapi;
  - ativos do exterior, renda fixa, fundos e previdência são atualizados à mão, pelo extrato.
- **Evolução do patrimônio:** é registrada mês a mês a partir do primeiro uso (não há histórico anterior).
- **Fechamento do cartão:** mudar o dia de fechamento vale para compras novas; as já lançadas ficam na fatura original.
- **Impostos:** os relatórios de IR são uma ajuda para organizar. Confira sempre com os informes da corretora e do banco.

---

## Estrutura

```
supabase/migrations/   tabelas, RLS, triggers, funções (faturas, recorrências, privacidade, backup)
scripts/               provisionar Supabase, criar família, links de senha, backup, testes de segurança
src/lib/               regras e cálculos (testados): money, invoice, relatorios, investimentos, financas, projecoes, assistente...
src/pages/             telas
src/components/        layout, formulários, gráficos, painéis por módulo
e2e/                   testes de ponta a ponta (Playwright)
```
