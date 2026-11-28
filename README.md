# Finanças da Família

Controle financeiro familiar para um casal (Titular e Cônjuge), em português do Brasil e em reais.

> Ferramenta de organização. Não substitui um consultor financeiro.

**Tecnologia:** React, TypeScript, Tailwind e Vite no frontend. Supabase (PostgreSQL com Row Level Security, Auth e Storage) no backend.

---

## Etapa 1: o que já funciona

- Login com e-mail e senha. As senhas são guardadas pelo Supabase Auth com hash bcrypt.
- Recuperação de senha por e-mail e troca de senha estando logado.
- Proteção contra força bruta:
  - no servidor, pelos limites de tentativas do Supabase;
  - na tela, com bloqueio crescente depois de 5 erros seguidos.
- Sessão que expira por inatividade. O tempo é configurável: 5 min a 4 h, padrão 30 min.
- Três visões no topo da tela: Minha, Cônjuge e Família.
- Privacidade: cada um decide se o outro vê os seus gastos pessoais.
  - A regra é aplicada no banco (RLS), não só na tela.
  - Os lançamentos ocultos também somem do histórico.
- Histórico de alterações: quem criou, editou ou excluiu cada item, e quando. É gravado pelo próprio banco e o navegador não consegue falsificar.
- Categorias e subcategorias:
  - criar, editar, renomear, arquivar e reativar;
  - escolher ícone e cor;
  - marcar o grupo 50/30/20;
  - excluir só quando a categoria não está em uso.
  - O app já vem com mais de 120 categorias padrão, nos módulos Casa, Veículo, Saúde, Pessoal, Assinaturas, Filhos, Pet, Outros e Rendas.
- Configurações: nomes da família, dependentes, tema claro, escuro ou do sistema, e a visão padrão ao abrir o app.
- Painel inicial simples: receitas, despesas, saldo, taxa de poupança e últimos lançamentos do mês.

## Etapa 2: o que já funciona

- **Lançamento rápido (botão +):** valor → categoria → dono → pronto. "Mais detalhes" abre o formulário completo.
- **Formulário completo:**
  - data, valor, categoria e subcategoria, dono, forma de pagamento, situação (pago / a pagar) e vencimento;
  - repetir todo mês, parcelas, observação e comprovante (foto ou PDF, até 10 MB, em armazenamento privado).
- **Campos que aparecem conforme a categoria:**
  - Salário: bruto e descontos (INSS, IR, plano de saúde, consignado…); o líquido é calculado sozinho.
  - Luz e água: consumo em kWh / m³.
  - Veículo: veículo; no combustível, também litros, hodômetro e posto. O app calcula km/l, custo por km e preço do litro.
  - Saúde: dedutível no IR e reembolsável (solicitado, em análise, pago, glosado), com o valor recebido.
- **Lançamentos:** busca, filtros (tipo, módulo, forma de pagamento, cartão, situação), duplicar, editar, excluir e confirmar recorrentes, além da aba "Recorrentes" (pausar, editar, excluir).
- **Rendas:** renda total, quanto cada um contribui (%) e descontos do salário.
- **Despesas por módulo** (Casa, Veículo, Saúde, Pessoais, Assinaturas, Filhos, Pet, Outros), com painéis próprios:
  - Casa: luz e água mês a mês, com variação contra a média.
  - Veículo: cadastro, km/l, custo por km, custo do mês e do ano, lembretes de manutenção por km ou data.
  - Saúde: reembolsos e relatório anual de dedutíveis no IR.
  - Assinaturas: "uso de verdade?" e total mensal e anual.
- **Cartões:**
  - vários cartões, só com os 4 últimos dígitos;
  - cada compra cai na fatura certa (compra no dia do fechamento vai para a próxima);
  - parcelas "3/10" e faturas futuras projetadas;
  - limite usado e disponível;
  - alertas de limite acima de 70% e de fatura perto de vencer;
  - marcar a fatura como paga;
  - importação de CSV (formato do Nubank e planilhas) e OFX.
- **Contas a pagar:** calendário de vencimentos (contas e faturas), vencidas e próximos 7 dias.
- **Orçamentos:** valor mensal por categoria, com barra e alertas em 80% e 100%.
- **Início:** alertas (a confirmar, vencendo, cartão, orçamento), faturas em aberto e contas dos próximos 7 dias.

## Testes

| Comando | O que testa |
|---|---|
| `npm test` | Regras de negócio: valores em R$, datas de fatura, parcelas, leitura de CSV/OFX, consumo do carro |
| `npm run testar:seguranca` | Segurança no Supabase real: privacidade, isolamento entre famílias, cartões, comprovantes |
| `npm run test:e2e` | O app no navegador (computador e celular), com as contas de teste, recriadas do zero a cada rodada |
| `npm run test:tudo` | Os três em sequência |

---

## Como instalar e testar

> **Atalho:** com o Node instalado e `supabase login` feito, o comando
> `bash scripts/provisionar-supabase.sh` executa sozinho os passos 2 a 5 abaixo.
> Depois, `node scripts/testar-seguranca.mjs` confere a segurança no banco real, usando as contas de teste.

> **App no Desktop:** o ícone "Finanças da Família" inicia o servidor local, se ainda não estiver rodando. Antes, ele recompila o app quando houve alteração no código. Depois, abre o app numa janela própria do Chrome.
> **Senhas:** `npm run links:senha -- email1 email2` gera links de uso único, válidos por 1 hora, para cada um definir a própria senha.

### 1. Pré-requisitos (Mac)

```bash
brew install node@22 supabase/tap/supabase
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # coloque esta linha no seu ~/.zshrc
npm install
```

### 2. Criar o projeto no Supabase (grátis)

1. Entre em <https://supabase.com>, crie uma conta e um projeto. Escolha a região **South America (São Paulo)**.
2. Em **Project Settings → API**, copie:
   - a **Project URL**;
   - a chave **anon / publishable**;
   - a chave **service_role / secret**. Esta é secreta: não compartilhe.
3. Copie `.env.example` para `.env.local` e preencha:

```bash
cp .env.example .env.local
```

### 3. Configurar o login no Supabase

Em **Authentication**, faça estes ajustes:

- **Sign In / Providers → Email:**
  - desligue **"Allow new users to sign up"**, porque o cadastro é só pelo script;
  - deixe a senha mínima em **8 caracteres**.
- **URL Configuration:**
  - em Site URL, coloque `http://localhost:5173`, ou o endereço publicado mais tarde;
  - em Redirect URLs, adicione `http://localhost:5173/nova-senha`.
- **Rate Limits:** os valores padrão já servem.

### 4. Criar as tabelas

```bash
npx supabase login
npx supabase link --project-ref SEU-PROJECT-REF   # o "ref" está na URL do painel
npx supabase db push
```

### 5. Criar a família e os dois logins

```bash
npm run setup:familia                   # pergunta nomes, e-mails e senhas
# ou, só para experimentar com dados FICTÍCIOS:
npm run setup:familia -- --demo-rapido  # titular.demo@example.com e conjuge.demo@example.com, senha Demo1234
```

### 6. Rodar o app

```bash
npm run dev     # abre em http://localhost:5173
```

---

## Roteiro de teste da etapa 1

| # | O que fazer | O que deve acontecer |
|---|---|---|
| 1 | Entrar como Titular | O Início mostra receitas, despesas e lançamentos do mês. |
| 2 | Trocar a visão entre Minha, Cônjuge e Família | Os números e a lista mudam conforme o dono de cada lançamento. |
| 3 | Errar a senha 5 vezes | O botão fica bloqueado por 30 s. Na próxima série de erros, o bloqueio dobra. |
| 4 | Clicar em "Esqueci minha senha" | Chega um e-mail com o link para `/nova-senha`. |
| 5 | Em Categorias, criar, editar e arquivar uma categoria e uma subcategoria | Tudo aparece em **Histórico** com o seu nome. |
| 6 | Tentar excluir uma categoria que tem lançamentos | Aparece o aviso "Este item está em uso. Arquive em vez de excluir." |
| 7 | Entrar como Cônjuge, ir em Configurações e desligar "pode ver meus gastos pessoais" | — |
| 8 | Voltar como Titular | Os gastos pessoais do Cônjuge somem do Início, da visão "Cônjuge" e do Histórico. |
| 9 | Em Configurações, pôr 5 minutos de inatividade e esperar | A sessão é encerrada, com um aviso na tela de login. |
| 10 | Testar no celular (`npm run dev -- --host` e abrir o IP do Mac) | Aparecem a barra inferior, o botão + e o menu "Mais". |

**Testes automáticos:** `npm test` testa a formatação e a leitura de valores em R$.

---

## Estrutura

```
supabase/migrations/   tabelas, RLS, triggers de histórico e categorias padrão
  ..._base.sql         estrutura da etapa 1
  ..._demo_data.sql    função de dados fictícios (só roda com --demo)
scripts/setup-familia.mjs   cria a família e os logins (usa a chave secreta, só local)
src/
  auth/        sessão, inatividade, visão Minha/Cônjuge/Família
  components/  layout (menu, barra inferior) e componentes de interface
  pages/       telas
  lib/         dinheiro (centavos), datas, ícones, tipos
```

### Decisões importantes

- **Dinheiro em centavos** (`bigint`) no banco e no código. Assim não há erro de arredondamento.
- **Segurança no banco:** todas as tabelas têm RLS. As funções `app.my_household_id()` e `app.can_see_owner()` decidem o que cada pessoa vê.
- **Dono do lançamento:** um membro (Titular, Cônjuge ou dependente) ou `NULL`, que significa Família/Conjunto.
- **Chave secreta** (`SUPABASE_SERVICE_ROLE_KEY`): fica só no `.env.local` e nunca recebe o prefixo `VITE_`.
