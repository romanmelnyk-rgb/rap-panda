// ==UserScript==
// @name         Belatra Crypto Interceptor [Ninja Tool]
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  Перехоплює AES функції гри, логує ключі/пейлоади, будує історію трафіку та дозволяє автоматично підміняти запити.
// @author       You
// @match        https://demo.bltr-static.com/*
// @match        https://*.belatragames.com/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==

(function() {
    'use strict';

    const bannerStyle = "color: #0f0; background: #000; font-size: 12px; padding: 4px;";
    console.log("%c[🥷 NINJA] Crypto Hook Injecting...", bannerStyle);

    const history = [];
    const MAX_HISTORY = 100;

    const record = (entry) => {
        const enriched = { timestamp: new Date().toISOString(), ...entry };
        history.push(enriched);
        if (history.length > MAX_HISTORY) history.shift();
        return enriched;
    };

    const NinjaTool = {
        history,
        replaceNextRequest(body) {
            unsafeWindow._NINJA_REPLACE_BODY = body;
            console.info("[🥷 NINJA] Наступний запит буде підмінено на: ", body);
        },
        replaceNextRequestWithHistory(index) {
            const item = history[index];
            if (!item || item.direction !== 'request') {
                console.warn(`[🥷 NINJA] Історія №${index} не є запитом або не існує.`);
                return;
            }
            this.replaceNextRequest(item.decrypted || item.encrypted || '');
        },
        clearHistory() {
            history.splice(0, history.length);
            console.info('[🥷 NINJA] Історію очищено.');
        },
        printHistory() {
            console.table(history.map((entry, i) => ({
                index: i,
                time: entry.timestamp,
                type: entry.type,
                direction: entry.direction || '-/',
                url: entry.url || 'n/a',
            })));
        },
    };

    unsafeWindow.NinjaTool = NinjaTool;

    // Зберігаємо оригінальний defineProperty, щоб не поламати React
    const originalDefineProperty = Object.defineProperty;

    // Перехоплюємо створення властивостей об'єктів
    Object.defineProperty = function(obj, prop, descriptor) {
        // Хук для encrypt
        if (prop === 'encrypt' && descriptor?.value && typeof descriptor.value === 'function') {
            const originalEncryptMethod = descriptor.value;
            console.log("%c[🥷 NINJA] Функцію encrypt знайдено і хукнуто!", "color: lime; font-weight: bold;");

            descriptor.value = function(data, key, size) {
                unsafeWindow._LUNA_KEY = key;
                unsafeWindow._LUNA_LAST_DATA = data;

                record({
                    type: 'crypto',
                    direction: 'request',
                    label: 'encrypt',
                    encrypted: data,
                    decrypted: data,
                    key,
                    keySize: size,
                });

                console.groupCollapsed(`%c[🔐 CRYPTO CALL] Data Length: ${data?.length ?? 'n/a'}`, "color: yellow; background: #333;");
                console.log("%c🔑 KEY:", "color: cyan; font-weight: bold;", key);
                console.log("%c📄 PLAINTEXT DATA:", "color: white;", data);
                console.log("%c📏 Key Size:", "color: gray;", size);
                try {
                    const parsed = JSON.parse(data);
                    console.log("🧩 JSON Object:", parsed);
                    if (parsed?.c) unsafeWindow._LUNA_LAST_COUNTER = parsed.c;
                } catch (e) {}
                console.groupEnd();

                return originalEncryptMethod.apply(this, arguments);
            };
        }

        // Хук для decrypt
        if (prop === 'decrypt' && descriptor?.value && typeof descriptor.value === 'function') {
            const originalDecryptMethod = descriptor.value;
            descriptor.value = function(encryptedData, key, size) {
                const result = originalDecryptMethod.apply(this, arguments);

                record({
                    type: 'crypto',
                    direction: 'response',
                    label: 'decrypt',
                    encrypted: encryptedData,
                    decrypted: result,
                    key,
                    keySize: size,
                });

                console.groupCollapsed(`%c[🔓 DECRYPT RESPONSE]`, "color: #0f0; background: #333;");
                console.log("🔑 Key used:", key);
                console.log("📦 Decrypted Result:", result);
                try { console.log("🧩 JSON:", JSON.parse(result)); } catch (e) {}
                console.groupEnd();

                return result;
            };
        }

        return originalDefineProperty.apply(this, arguments);
    };

    // Перехоплення fetch для збору історії запитів/відповідей
    const originalFetch = unsafeWindow.fetch.bind(unsafeWindow);
    unsafeWindow.fetch = async function(input, init = {}) {
        const url = typeof input === 'string' ? input : input?.url || '';
        let body = init?.body;

        // Підміна наступного запиту, якщо задано
        if (typeof unsafeWindow._NINJA_REPLACE_BODY !== 'undefined') {
            body = unsafeWindow._NINJA_REPLACE_BODY;
            init = { ...init, body };
            console.warn('[🥷 NINJA] Body підмінено за допомогою replaceNextRequest');
            delete unsafeWindow._NINJA_REPLACE_BODY;
        }

        let encryptedBody = body;
        if (body && typeof body !== 'string') {
            try { encryptedBody = JSON.stringify(body); } catch (e) { encryptedBody = String(body); }
        }

        record({ type: 'http', direction: 'request', url, encrypted: encryptedBody, decrypted: encryptedBody });

        const response = await originalFetch(input, init);
        const clone = response.clone();
        const text = await clone.text();

        record({ type: 'http', direction: 'response', url, encrypted: text, decrypted: text, status: response.status });

        return response;
    };

    console.log("%c[🥷 NINJA] Hook встановлено. Керуйте через unsafeWindow.NinjaTool", bannerStyle);
})();
