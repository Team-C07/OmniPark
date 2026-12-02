# Immagine per l'avvio locale con Docker (OMP-69): non è usata dal rilascio su Vercel.
# Node.js come in .nvmrc.
FROM node:26.13.0-slim

WORKDIR /app

ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# DATABASE_URL serve solo durante la build, come su Vercel dove la variabile è sempre impostata.
# Con cacheComponents, next build prova a pre-renderizzare le route GET: alcune creano il pool
# (ottieniPool) prima di leggere la richiesta, e senza la variabile risponderebbero con un errore.
# Il pool non si collega finché non c'è una query, quindi in build il database non serve.
# È un ARG e non un ENV: a runtime vale la DATABASE_URL impostata in compose.yaml.
ARG DATABASE_URL=postgres://omnipark:omnipark_locale@db:5432/omnipark
RUN DATABASE_URL="$DATABASE_URL" npm run build

EXPOSE 3000

# Applica le migrazioni non ancora applicate, poi avvia l'applicazione sulla porta 3000.
CMD ["sh", "-c", "npm run db:migrate && exec npm start"]
