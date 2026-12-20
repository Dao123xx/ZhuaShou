FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    curl \
    ca-certificates \
  && curl -fL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp" -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .

ENV ZHUASHOU_CLOUD=1
ENV HOST=0.0.0.0
EXPOSE 8080

CMD ["node", "bin/zhuashou.mjs", "ui", "--no-open"]
