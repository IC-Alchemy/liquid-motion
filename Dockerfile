# Serves Liquid Studio, where you build films in the browser. Your own GPU draws them, so the server needs none.
# Films and pictures are kept in /data: put a volume there, or they are lost when the container is replaced.
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 LIQUID_DATA=/data
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY bin bin
COPY cli cli
COPY src src
COPY studio studio
COPY fonts fonts
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 CMD wget -qO /dev/null "http://127.0.0.1:$PORT/healthz" || exit 1
CMD ["node", "bin/liquid.mjs", "studio", "--public"]
