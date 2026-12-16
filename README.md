# ShelfTalk

**English and Hindi voice ordering for a neighbourhood kirana store**

[Try the live demo](https://shelftalk-stocktake.vercel.app/) · [Quick guide](https://shelftalk-stocktake.vercel.app/guide.html) · [Project note](PROJECT_NOTE.md)

## Use case

Imagine checking kitchen cupboards while making breakfast. You need eggs, sugar and bread. With ShelfTalk, you can call out each item as you notice it, change a quantity and hear the total without putting down what you’re holding.

The idea is to make a small grocery order feel like telling a shopkeeper what you need. It’s also useful for customers who prefer speaking Hindi to typing a shopping list. ShelfTalk turns the conversation into an itemised cart and a receipt you can copy or download as a CSV.

**Demo scope** — Six products with sample prices in rupees. Checkout runs in the current tab. It never submits an order to a shop, charges a customer or schedules delivery.

## Try it in a minute

Open the [demo](https://shelftalk-stocktake.vercel.app/) in Chrome, choose a language, select **Start voice order** and allow microphone access. Wait for **Listening** between turns.

| Say | Expected result |
| --- | --- |
| “Add two eggs one sugar” | Two eggs and one bag of sugar, ₹62 |
| “Two breads” | Two loaves added, bringing the total to ₹152 |
| “Add two more” | Four loaves in the cart |
| “Make that two” | Back to two loaves |
| “Checkout” | The agent reads back the cart and asks for confirmation |
| “Confirm order” | A local demo receipt with five units totalling ₹152 |

For a fresh Hindi order, try “मुझे दूध के चार पैकेट दो”, then “ऑर्डर दिखाओ” and “ऑर्डर पक्का करें”. Spoken replies depend on the available device voices. Text input and quantity buttons use the same cart.

![ShelfTalk showing two eggs, one bag of sugar and two loaves for ₹152 in a typed example](docs/order-preview.png)

## What testing changed

A friend tried an early version in Chrome on Windows. The microphone sometimes missed speech. A working mic and a working transcription service turned out to be two different things. **Test mic** now shows local signal strength. The browser retries silent turns and offers on-device recognition.

| Problem observed during development | Change |
| --- | --- |
| A friend said “add two milk” and the transcript contained “too”. | The agent checks whether the speaker meant two milk packets before committing the change. |
| The same friend ran into an error on a second try in Hindi. | Updated Hindi prompts and the product and quantity parser. |
| “Give me milk four” could become “milk for” or “milk flour”. | The agent asks for confirmation before applying an uncertain quantity. |
| The original stocktake treated four as the quantity left and suggested ordering eight. | Direct ordering now adds four packets. |
| “Add two eggs one sugar” failed without “and”. “Two breads” also failed. | The parser accepts adjacent quantity and product pairs and plural names. |
| An unrelated milk example played after an unknown request. | The agent keeps the original transcript visible and offers product buttons. |

Automated browser tests and synthetic speech checks cover these examples. A repeat trial with the same person on the revised version would help measure real-world improvement.

## Run locally

Clone the repository and start the Python 3 server.

```sh
git clone https://github.com/Lavish911/ShelfTalk.git
cd ShelfTalk
python3 serve.py
```

On Windows, double-click `start.bat` or run `py -3 serve.py`. Open the printed localhost address in Chrome. The app needs no API key or build step. Hosted microphone access requires HTTPS.

## Code, prompts and configuration

| File | What to look for |
| --- | --- |
| [engine.js](engine.js) | Product aliases, unit prices, bilingual dialogue, quantity parsing and checkout rules |
| [voice.js](voice.js) | Recognition and synthesis settings, retry logic, microphone test and optional Whisper Tiny |
| [app.js](app.js) | Language switch, event handlers, cart rendering, receipt and CSV export |
| [index.html](index.html) and [style.css](style.css) | Page structure, labels and responsive layout |
| [test.js](test.js), [ui.test.js](ui.test.js) and [smoke.py](smoke.py) | Dialogue, simulated speech events and browser tests |

There is no hidden system prompt or runtime LLM. JavaScript rules interpret a transcript. A request produces a proposed cart and validates every item before updating the quantities. Undo restores the previous cart for the whole turn. A low-confidence reading or a possible sound-alike waits for confirmation.

Browser mode requests up to five alternatives and waits 850 ms for split final results. Recognition confidence between zero and 0.65 prompts a check. A zero score is treated as unavailable. The controller ignores late callbacks from interrupted turns.

Browser speech recognition may process audio online. Optional on-device mode downloads Transformers.js 3.8.1 and the quantized Xenova/whisper-tiny model on first use. It processes short audio clips locally in memory. Reloading clears the cart and transcript. Save a receipt first if you need it.

## Run the tests

With Node.js 20 or newer, run the dialogue and voice-controller tests.

```sh
node --test test.js ui.test.js
```

For browser tests, use Python 3 with Playwright.

```sh
python -m pip install playwright
python -m playwright install chromium
python smoke.py
```

Set `BROWSER_CHANNEL` to `chrome` to use installed Chrome. Set `DEMO_URL` to check the hosted version. The browser suite simulates speech events so it can exercise permission errors, corrections, checkout, CSV export and Hindi without opening a real microphone.

## Trade-offs and next steps

The small catalogue and rule-based dialogue make mistakes reproducible. They also limit vocabulary. Each request supports whole quantities up to 99 per product. A confident transcription error can still reach the cart, so the agent reads the order back before confirmation.

With another week, the priority would be to let kirana shops upload their own products and prices. To evaluate voice reliability, compare retries, incorrect quantities and completion time in a quiet room and a noisy kitchen. For 1,000 customers, a real shop would also need separate customer sessions, server-side price and availability checks and protection against duplicate orders.

## Tools

HTML, CSS, JavaScript, browser speech APIs, Transformers.js, Whisper Tiny, Node.js, Python, Playwright and Vercel. OpenAI Codex assisted with implementation, tests and documentation.
