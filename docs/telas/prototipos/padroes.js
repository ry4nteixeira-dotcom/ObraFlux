// Abre os diálogos de exemplo. Fechar é nativo: Esc ou um botão do form method="dialog".
for (const button of document.querySelectorAll('[data-open]')) {
  button.addEventListener('click', () => document.getElementById(button.dataset.open).showModal())
}
