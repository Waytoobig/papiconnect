FROM node:22-bookworm-slim AS frontend-build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.18.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN CI=1 pnpm install --frozen-lockfile
COPY . .
RUN pnpm build:static

FROM python:3.12-slim
WORKDIR /app
COPY --from=frontend-build /app/dist/public ./dist/public
COPY backend ./backend
ENV PORT=3000
EXPOSE 3000
CMD ["python3", "backend/app.py"]
