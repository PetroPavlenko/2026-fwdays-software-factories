# Runner: виконує кандидата (index.html) у headless Chromium. Мережі й еталонів тут немає.
# Базовий образ зафіксований за digest (ADR-0001, редакція 4).
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/pw NODE_ENV=production
WORKDIR /opt/runner
RUN npm init -y >/dev/null && npm install --save-exact playwright-core@1.66.1 \
 && npx playwright-core install --with-deps chromium-headless-shell \
 && rm -rf /var/lib/apt/lists/* /root/.npm
COPY observe.mjs /opt/runner/observe.mjs
USER node
ENTRYPOINT ["node", "/opt/runner/observe.mjs"]
