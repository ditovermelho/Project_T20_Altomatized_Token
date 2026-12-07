# Database

## Descrição
Este diretório armazena os arquivos `.JSON` gerados pela extração de dados dos livros oficiais de Tormenta 20. Os dados aqui armazenados são utilizados pela aplicação web e o módulo do Foundry para gerar e preencher as fichas automaticamente.

## Estrutura
- `/json`: Subdiretório contendo os arquivos JSON estruturados por tipo de dado (habilidades, magias, classes, etc.).

## Formato dos Arquivos
Os arquivos `.JSON` seguem uma estrutura padronizada para garantir a compatibilidade com a aplicação Web e o Foundry VTT. Um exemplo básico de uma habilidade em JSON:

```json
{
  "nome": "Ataque Poderoso",
  "descricao": "Você pode sacrificar precisão por dano.",
  "efeito": {
    "bonusAtaque": -2,
    "bonusDano": +4
  }
}
