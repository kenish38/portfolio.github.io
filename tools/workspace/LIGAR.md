# Ligar a área de trabalho

**Ligada em 23/12/2026.** Os passos 1 a 3 já foram feitos; o guia fica para refazer num projeto novo. Para o dia a dia, valem o passo 4 e o "Bom saber".

A página já está pronta em `henriquerocha.dev.br/workspace/`, mas precisa de um lugar privado para guardar os dados do time. O site é público e não tem servidor, então quem guarda é o **Supabase** (um banco de dados na internet, com plano grátis e sem cartão). É uma vez só, uns 15 minutos.

No fim, você manda para o Claude **duas coisas** que podem ficar à vista: o endereço do projeto e a chave **publishable**. Nunca mande nem cole em lugar nenhum a chave **secret** (`sb_secret_...`), a senha do banco nem o **Client Secret** do Discord.

Os nomes dos botões são os de dezembro de 2026; se algum mudou de lugar, procure pelo nome.

## 1. Criar o banco

1. Entre em [supabase.com](https://supabase.com), crie a conta e um projeto novo no plano **Free**. Região: **South America (São Paulo)**. Guarde a senha do banco num lugar seguro.
2. No menu da esquerda, abra o **SQL Editor** e comece uma consulta nova.
3. Abra o arquivo [`banco.sql`](banco.sql), copie **tudo** e cole lá. Rode (**Run**). Se aparecer um aviso de operação destrutiva, pode confirmar: ele só troca as regras de acesso do próprio arquivo, não apaga dados.
4. Embaixo aparece **SEU CÓDIGO DE DONO** (como `AF34-5C19-8121-04DD`). Copie e guarde: é o que faz de você o dono, no primeiro acesso. Vale 7 dias e uma vez só. Perdeu? Rode o arquivo de novo e sai outro.

## 2. Ligar o login pelo Discord

1. No Supabase: **Authentication**, depois **Sign In / Providers**. Abra **Discord** e copie a **Callback URL** (`https://SEU-PROJETO.supabase.co/auth/v1/callback`).
2. Em [discord.com/developers](https://discord.com/developers/applications): **New Application**, com o nome que o time vai ver ao entrar (por exemplo, "Área de trabalho"). Use um aplicativo novo, não o do bot da loja.
3. No aplicativo: **OAuth2**. Em **Redirects**, **Add Redirect**, cole a Callback URL e salve (**Save Changes**).
4. Na mesma página, copie o **Client ID** e o **Client Secret**. Volte ao Supabase, cole os dois em **Discord**, ligue **Discord Enabled** e salve. O Client Secret só vai para esse campo.
5. Ainda em **Sign In / Providers**, abra **Email** e desligue. Sem isso, qualquer pessoa consegue criar uma conta por e-mail (ela não veria nada do time, mas não há por que deixar).
6. Em **Authentication**, **URL Configuration**: em **Site URL** ponha `https://henriquerocha.dev.br/workspace/`, e em **Redirect URLs** adicione o mesmo endereço.

## 3. Mandar o endereço e a chave

No Supabase, clique em **Connect** (no alto do projeto) ou abra **Settings**, **API Keys**. Copie:

- o endereço do projeto: `https://SEU-PROJETO.supabase.co`
- a chave **publishable**: começa com `sb_publishable_`

Mande as duas para o Claude, que põe em `js/workspace-config.js` e publica. (À mão: preencha `url` e `key` nesse arquivo, troque `*.supabase.co` pelo endereço do seu projeto na linha `Content-Security-Policy` de `workspace/index.html`, rode `python3 tools/versao.py` e publique.)

## 4. Entrar e chamar o time

1. Abra `henriquerocha.dev.br/workspace/`, entre com o Discord e cole o seu código de dono. Depois monte o seu perfil (para o dono, a função é opcional).
2. Em **Time**, **Convidar alguém**: sai um link que vale para uma pessoa só, por 7 dias. Mande no Discord. A pessoa abre, entra com o Discord dela e monta o perfil: nome, função e a cor da função. É pela função que as tarefas chegam até ela.
3. Para tirar alguém: **Time**, abra a pessoa, **Tirar do time**. O acesso acaba na hora.

Não convide ninguém para dentro do Supabase: lá, até o papel mais baixo do plano grátis enxerga a chave secreta. O time só precisa da página.

## Bom saber

- **Limites do plano grátis:** 500 MB de dados, 1 GB de imagens e 5 GB de tráfego por mês. Passou, o Supabase avisa e limita; não cobra.
- **Pausa:** um projeto quase sem uso por uma semana é pausado. Os dados ficam, e você religa no painel do Supabase. O site manda um sinal de vida todo dia para evitar isso, mas o Supabase não garante.
- **Cópia de segurança:** o plano grátis não faz. Em **Time**, **Baixar a cópia** guarda tudo num arquivo (menos as imagens). O que alguém apaga vai para a **Lixeira**, e só o dono apaga de vez.
- **O ícone do jogo não aparece** (só a letra do nome): o link do projeto precisa ter o número (`roblox.com/games/123456/…`, e não o de compartilhar), e o banco precisa da função `game_icon` (rode o `banco.sql` de novo).
- **Quando `banco.sql` mudar:** rode de novo no SQL Editor. Nada do que o time escreveu é apagado.
