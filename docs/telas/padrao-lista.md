# Padrão: lista

**Situação: proposta (T063), aguardando a sua aprovação (T067).** Amostra: [padrao-lista.html](prototipos/padrao-lista.html). Usado em clientes, lançamentos, profissionais e pessoas.

## Estrutura

1. Título na moldura, com uma frase curta.
2. Busca, filtros e a ação principal. Os filtros ficam no endereço, para voltar e compartilhar.
3. Linhas: nome (leva ao detalhe), apoio, situação. No celular, empilhadas; nunca rolagem lateral.
4. Páginas: "1 a 50 de 128", Anterior e Próxima (`page_size` 50, máximo 100).

## Estados

| Estado | O que mostra |
|---|---|
| Carregando | Esqueleto no lugar das linhas e "Carregando" para leitor de tela; depois de 5 s, o aviso do servidor |
| Vazia pela primeira vez | Título, o porquê e a ação de criar |
| Vazia por filtro | O que foi buscado e "Limpar a busca" |
| Erro | O que não carregou, o código e "Tentar de novo" |
| Sem permissão | Que não há acesso, a quem pedir e como voltar |
| Conteúdo | As linhas; nome longo quebra em linhas, sem cortar |
