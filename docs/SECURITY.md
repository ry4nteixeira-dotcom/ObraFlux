# Segurança

## 1. O que protegemos e de quem

| Ameaça | Impacto | Controles |
|---|---|---|
| Empresa acessa dado de outra | Fim da confiança no produto | SEC-01 a SEC-03 |
| Conta tomada por senha vazada ou força bruta | Exposição financeira | SEC-04 a SEC-06, SEC-08, SEC-23, SEC-26 |
| Pessoa de campo vê margem ou diária dos colegas | Conflito interno na empresa cliente | SEC-09 |
| Link de orçamento vazado ou adivinhado | Exposição da proposta | SEC-10 |
| Site malicioso age em nome da pessoa | Alteração indevida | SEC-04, SEC-07 |
| Perda do banco | Perda do negócio do cliente | SEC-14 |
| Segredo no repositório | Acesso total | SEC-12 |
| Pedido gigante ou envio em massa | Sistema fora ou cota de e-mail esgotada para todos | SEC-21, SEC-22 |
| Link falso em e-mail legítimo | Roubo de conta | SEC-24 |
| Erro ou documentação da API expõe o interior do sistema | Facilita o ataque | SEC-25 |
| Texto digitado vira comando no banco | Vazamento ou perda | SEC-27 |
| SEC-28 | Segunda etapa opcional por pessoa (TOTP, RFC 6238). O segredo sai de uma chave do servidor e de um nonce; o banco não o guarda. Cada código vale uma vez; 5 tentativas por conta em 15 min. 8 códigos de recuperação de uso único, guardados só como hash. Ligar encerra as outras sessões; redefinir a senha não desliga |

## 2. Controles

| ID | Controle |
|---|---|
| SEC-01 | RLS em toda tabela com `organization_id`, exceto `sessions`, consultada antes de haver empresa ativa |
| SEC-02 | Teste lê o catálogo do PostgreSQL e falha se uma tabela nova ficar sem política |
| SEC-03 | A API não inicia se seu papel for superusuário, tiver `BYPASSRLS` ou for dono das tabelas |
| SEC-04 | Sessão: token aleatório de 256 bits, só o hash no banco, cookie `__Host-` com `HttpOnly`, `Secure` e `SameSite=Lax`. Expira em 7 dias sem uso ou 30 dias no total. Renovada ao entrar e ao trocar de empresa |
| SEC-05 | Senhas com Argon2id, (mínimo de 19 MiB, 2 iterações, paralelismo 1), entre 12 e 128 caracteres, sem regras de composição, recusando senhas comuns |
| SEC-06 | Limite de tentativas por conta **e** por IP em login, redefinição, convite e decisão pública. Gravado no banco, pois a memória some quando o servidor dorme |
| SEC-07 | Métodos que alteram dados exigem `Origin` igual a `APP_ORIGIN`; quando há corpo, ele é JSON, exceto no envio de fotos (`multipart/form-data`). Nenhum `GET` altera dados |
| SEC-08 | Login e redefinição respondem da mesma forma para e-mail existente ou não |
| SEC-09 | Permissão negada por padrão: teste falha se uma rota não declarar permissão ou `public`. Papel de campo usa esquemas sem valores |
| SEC-10 | Token público derivado por HMAC de orçamento e nonce, só hash no banco. Página com `noindex`, `Referrer-Policy: no-referrer` e `Cache-Control: no-store`. Trocar o nonce revoga o link |
| SEC-11 | Logs sem corpo, e-mail, documento, cookie ou token. **Os caminhos de link público, convite e portal contêm token e são mascarados** |
| SEC-12 | Segredos só no provedor e no GitHub Secrets, distintos por ambiente. Varredura de segredos no CI |
| SEC-13 | CSP sem script inline, HSTS, `frame-ancestors 'none'`, `nosniff`. React sem HTML bruto |
| SEC-14 | Backup diário por `pg_dump`, cifrado antes de sair do executor, guardado como artefato do GitHub por 30 dias. A partir das fotos, cópia semanal delas em um segundo local, sem propagar exclusões. Restauração ensaiada antes do piloto e a cada trimestre |
| SEC-15 | Dependências com lockfile e auditoria no CI, que falha com vulnerabilidade alta ou crítica já corrigível. Skills de terceiros são lidas antes de instalar |
| SEC-16 | CSV: célula de texto iniciada por `=`, `+`, `-`, `@`, tabulação ou retorno de linha é neutralizada, evitando execução de fórmula na planilha |
| SEC-17 | Ações sensíveis entram na auditoria na mesma transação: papéis, decisão de orçamento, baixa, estorno, cancelamento, fechamento, saldo inicial do caixa, supressão e exportação |
| SEC-18 | Portal: link com token (como SEC-10) **e** código de 6 dígitos enviado ao e-mail do cliente, válido por 10 minutos e com 5 tentativas. Um código ativo por obra; no mínimo 60 s entre pedidos, 5 por hora e 10 por dia, por obra e por IP. Cliente sem e-mail não tem portal. Sessão de 7 dias, restrita a uma obra e revogável. Gerar o acesso e trocar o e-mail de cliente com portal ativo exigem proprietário ou administrador; a troca encerra as sessões e é auditada |
| SEC-19 | Fotos: recusa arquivo acima de 10 MB ou 40 megapixels antes de decodificar; o servidor regrava a imagem, remove metadados, gera o nome e guarda em bucket privado. Acesso só por URL assinada de curta duração. Excluir apaga o arquivo após o commit, com limpeza periódica de órfãos |
| SEC-20 | Exclusão a pedido e encerramento de empresa: script operacional, rodado com o papel dono, que anonimiza dados pessoais e preserva os valores do histórico. Escrito e ensaiado em banco de teste antes do piloto; cada execução é registrada |
| SEC-21 | Corpo JSON até 1 MB (`413`); fotos seguem SEC-19. Todo texto tem tamanho máximo e toda lista, máximo de itens. Caractere nulo é recusado |
| SEC-22 | Cadastro, reenvio de confirmação, convite e envio de proposta têm limite por IP, conta e empresa. Proposta inicial: 5 cadastros por IP por hora e 20 e-mails por empresa por dia, porque a cota gratuita de 100 por dia é de todas juntas. Cota esgotada: a tela avisa e oferece copiar o link |
| SEC-23 | O IP usado nos limites é o informado pelo proxy da hospedagem, nunca um valor que o visitante possa enviar em `X-Forwarded-For`. O bloqueio dura 15 minutos, nunca é permanente, para ninguém travar de vez a conta alheia |
| SEC-24 | Links de e-mail são montados a partir de `APP_ORIGIN`, nunca do cabeçalho `Host`. Depois de entrar, só se redireciona para caminho interno. Texto digitado é escapado no HTML do e-mail |
| SEC-25 | Em produção, `/docs` e `/openapi.json` ficam desligados. Erro inesperado devolve só `request_id`, sem pilha, SQL ou nome interno. Respostas autenticadas usam `Cache-Control: no-store`. Nenhum cabeçalho CORS é enviado. A rota de medição `/api/v1/diag` fica desligada (`404`) salvo durante uma medição |
| SEC-26 | Confirmação de e-mail vale 24 h e redefinição de senha, 1 h, ambas de uso único. Login com e-mail inexistente faz o mesmo cálculo de senha, para o tempo não revelar quem tem conta. No máximo 4 cálculos de senha simultâneos, por causa da memória |
| SEC-27 | Consultas só com parâmetros, nunca SQL montado com texto digitado. Ordenação e filtro aceitam apenas nomes de uma lista fixa |

## 3. Riscos aceitos na versão 1

- **Segunda etapa opcional** (SEC-28). Quem não liga depende de SEC-05 e SEC-06; antes da abertura pública, decidir se proprietário e administrador serão obrigados.
- **`users` sem RLS.** O login precisa buscar por e-mail. Só o módulo `identity` acessa, e a regra de importação é testada.
- **Quem tem o link público pode aceitar.** É o preço de não exigir conta do cliente final. O nome é declarado, não verificado, e a empresa recebe aviso por e-mail para contestar (RF-37). O portal exige código porque mostra mais: pagamentos, fotos e andamento.
- **Papéis internos dependem da aplicação.** O RLS isola empresas, não cargos.
- **O cadastro revela se um e-mail já tem conta.** Esconder isso mudaria o fluxo de entrada. SEC-22 limita a sondagem.
- **Não há teste de invasão por terceiros.** A revisão é interna. Recomendado antes de cobrar.

## 4. LGPD

Orientação técnica, **não parecer jurídico**. Termos, política e contrato de tratamento precisam de revisão profissional antes de clientes pagantes.

| Dado | Papel provável do ObraFlux |
|---|---|
| Conta de quem usa o sistema | Controlador |
| Clientes e profissionais cadastrados pelas empresas | Operador, em nome da empresa |

- **Fotos** podem mostrar pessoas e a casa do cliente. O termo com a empresa precisa cobrir isso, e a localização embutida na imagem é removida (SEC-19).
- **Minimização:** documento, endereço e telefone são opcionais. Não coletar RG, dado bancário ou de saúde.
- **Localização:** no plano gratuito os dados ficam nos EUA. Isso precisa constar na política e ter base adequada para transferência internacional.
- **Direitos:** exportação pelo produto (RF-22); fotos são entregues sob pedido, por script; correção na tela; exclusão por solicitação, com anonimização do que o histórico financeiro precise manter (SEC-20).
- **Encerramento:** dados exportáveis por 30 dias (a exportação da RF-22 não cobre tudo; o restante sai pelo script da SEC-20, sob pedido) e depois excluídos. Backups expiram em mais 30.
- **Pilotos** precisam saber por escrito que o sistema está em teste e onde os dados ficam.

## 5. Verificação

Toda fase passa pela skill `security-review` antes de concluir. Antes do piloto: revisão completa deste documento controle a controle, teste de restauração e tentativa manual de cruzar empresas.
