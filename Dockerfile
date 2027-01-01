# Serves the live preview of one film. Each visitor's own GPU draws it, so the server needs none.
# Choose the film with the build argument FILM: a folder in this repository.
ARG FILM=examples/swarmory

# The sound is not in git, so it is made here.
FROM python:3.13-slim AS sound
ARG FILM
WORKDIR /app
COPY audio/requirements.txt audio/
RUN pip install --no-cache-dir -r audio/requirements.txt
COPY --from=node:22-slim /usr/local/bin/node /usr/local/bin/node
COPY . .
RUN mkdir -p "$FILM/out" && if [ -f "$FILM/music.py" ]; then node bin/liquid.mjs audio --project "$FILM"; fi

FROM node:22-alpine
ARG FILM
ENV NODE_ENV=production FILM=$FILM PORT=3000
WORKDIR /app
COPY package.json ./
COPY bin bin
COPY cli cli
COPY page page
COPY src src
COPY fonts fonts
COPY --from=sound --chown=node:node /app/$FILM $FILM
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 CMD wget -qO /dev/null "http://127.0.0.1:$PORT/info" || exit 1
CMD ["sh", "-c", "exec node bin/liquid.mjs serve --project \"$FILM\""]
