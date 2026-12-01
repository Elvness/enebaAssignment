FROM php:8.3-cli-alpine

RUN apk add --no-cache postgresql-dev \
    && docker-php-ext-install pdo pdo_pgsql \
    && printf "upload_max_filesize=32M\npost_max_size=36M\nmemory_limit=256M\n" > /usr/local/etc/php/conf.d/uploads.ini

WORKDIR /app

COPY backend/ /app/
COPY db.sql /app/sql/db.sql
COPY seed.sql /app/sql/seed.sql
COPY migrations/002_seller_imports.sql /app/sql/002_seller_imports.sql
COPY migrations/003_resilience_rate_limit.sql /app/sql/003_resilience_rate_limit.sql
COPY migrations/004_admin_and_discounts.sql /app/sql/004_admin_and_discounts.sql

ENV PORT=8080
ENV WORKER_CONCURRENCY=4
ENV ENABLE_EMBEDDED_WORKERS=false
EXPOSE 8080

CMD ["sh", "-c", "php /app/scripts/init_db.php && if [ \"$ENABLE_EMBEDDED_WORKERS\" = \"true\" ]; then php /app/scripts/worker_pool.php & fi && exec php -S 0.0.0.0:${PORT:-8080} -t /app/public /app/public/index.php"]
