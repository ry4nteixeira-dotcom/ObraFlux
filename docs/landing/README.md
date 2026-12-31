# Peças da landing

A landing é estática e não tem etapa de build. O que aqui está **gera** arquivos que vão para `landing/`;
só é preciso rodar ao mudar a maquete ou a versão do three.js.

| Fonte | Gera |
|---|---|
| `three.entry.js` | `landing/vendor/three.min.js`, só com o que a landing usa (three.js r188, MIT) |
| `cenas.js` e `render.mjs` | as imagens 3D em `landing/img/` |

As peças comuns (`landing/maquete.js`, `landing/apartamento.js` e `landing/parede-obra.js`) servem às imagens, à montagem do topo e à parede animada.

```bash
# numa pasta temporária, fora do repositório
npm i three@0.188.0 esbuild playwright
export NODE_PATH=$PWD/node_modules
npx esbuild <repo>/docs/landing/three.entry.js --bundle --format=esm --minify --legal-comments=inline \
  --banner:js="/*! three.js r188, MIT, https://github.com/mrdoob/three.js/blob/r188/LICENSE */" \
  --outfile=<repo>/landing/vendor/three.min.js
# ainda na pasta temporária, de onde o script pega esbuild e playwright
node <repo>/docs/landing/render.mjs            # todas as imagens
node <repo>/docs/landing/render.mjs maquete    # só uma
```
