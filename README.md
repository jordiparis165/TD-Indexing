# TD - Indexing ERC20 Transfers
## Jordi Paris
Dans ce TD, j'ai fait un indexeur des events Transfer ERC20 
sur Ethereum Sepolia.

Le projet contient:
- un indexeur (historique + temps reel)
- une base SQLite
- une API REST pour faire des recherches
- un cache memoire
- des metrics Prometheus
- une petite interface web pour voir les transferts

## Installation
```bash
npm install
cp .env.example .env
```

Exemple de `.env`:
```env
RPC_URL=https://eth-sepolia.g.alchemy.com/v2/your-api-key
DB_PATH=./data/indexer.db
PORT=3000
START_BLOCK=7000000
POLL_INTERVAL_MS=4000
BLOCK_BATCH_SIZE=10
```


## Lancer le projet

Mode dev:
```bash
npm run dev
```

Build + run:
```bash
npm run build
npm start
```

Interface web: `http://localhost:3000`

## rapport (court)

### Architecture choisie
- `Indexer`: lit les logs `Transfer` par batch
- `Repository`: ecriture/lecture SQLite
- `API`: Express + SSE pour le live
- `Observabilite`: cache + metrics

### Difficultes rencontrees
- gestion des `uint256` sans perte (stockage texte + conversion `bigint`)
- limitation `eth_getLogs` sur plan RPC gratuit
- certains logs ont le meme topic `Transfer` mais ne sont pas ERC20 stricts

### Pistes d'amelioration
- ajouter PostgreSQL pour gros volume
- faire des endpoints d'agregation (volume par token/adresse)
- multichain (plusieurs networks)

## 8. Commandes utiles
```bash
npm run dev
npm run build
npm start
npm test
```
