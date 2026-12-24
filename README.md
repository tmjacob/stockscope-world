# StockScope World

A web page for teaching time series analysis with share prices. Open `index.html` in a current Chrome, Edge, Firefox or Safari. Nothing needs to be installed. Keep the `data` folder beside it: it holds the company descriptions.

## What it does

- Choose a country, a stock exchange, a category (sector, industry or company size) and a share. 97,213 shares on 77 exchanges are listed. You can also search all of them by name or ticker.
- See the details of the share: ISIN, sector, industry, size, currency, head office, description, last price, yearly range, volume and dividends.
- Pick start and end dates from the calendar. The page collects open, high, low, close, adjusted close, volume, dividends and splits, and names the source.
- Missing days (weekends, holidays) take the previous available price, so the series is continuous.
- Plot the price, candlesticks, volume, daily change, volatility or RSI.
- Export to Excel: the continuous series, the trading days with 13 computed features, the forecasts and the accuracy table.
- Forecast with ten models and their average: random walk, drift, exponential smoothing, Holt damped trend, theta, ARIMA, AR-GARCH, trend and season, vector autoregression (price, volume and range) and a neural network.
- Read how accurate each model was on hidden past data.

## Share it with GitHub Pages

1. Unzip the download on your computer.
2. Create a new public repository on GitHub.
3. Choose **Add file > Upload files**, drag in everything from the unzipped folder, including the `data` folder, and choose **Commit changes**.
4. Open **Settings > Pages**, set the source to **Deploy from a branch**, choose `main` and `/ (root)`, and save.
5. After a minute or two the page is live at `https://YOUR-NAME.github.io/YOUR-REPOSITORY/`.

## Where the prices come from

| Source | Covers | Notes |
|---|---|---|
| Yahoo Finance | All listed exchanges | Tried first. Yahoo does not answer other web pages directly, so the request goes through the free public relay cors.dev, with allorigins.win in reserve. The relay sees the ticker and the dates. Yahoo's service is unofficial and can change or refuse requests. In a December 2026 check it had no recent prices for the Aquis, Berlin, EuroTLX, Colombo and Moscow exchanges, and often only the latest price for Cboe Canada, Egypt and some BSE shares. For those BSE shares the page uses the same share on the NSE and says so |
| National Stock Exchange of India | NSE shares, from December 2023 | Official end-of-day files, through [nse-daily-ohlcv](https://github.com/Chaudharyrohit2506/nse-daily-ohlcv) on GitHub. Used when Yahoo cannot be reached. The page detects splits and bonus issues itself |
| Twelve Data | United States with a free key | Optional |
| Built-in copy | 20 large NSE shares | Works offline |
| Your own CSV file | Any share | Needs a Date and a Close column |

75 more exchanges, such as Dhaka, Karachi and Lagos, have no free share list. The page names them, links to their sites where known, and takes a CSV file.

Lists and descriptions: [FinanceDatabase](https://github.com/JerBouma/FinanceDatabase), MIT. Flags: [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons), MIT. Charts: [Plotly.js](https://plotly.com/javascript/), MIT.

## Files

- `index.html`, `data/`: the finished page
- `src/`: the readable source. `author.json` holds the author details shown at the foot of the page. `models.js` holds the models, `data.js` reads and exports prices, `build_data.py` and `build.py` put the page together
- `tests/`: checks of the data handling, the models and the page. `live_test.py` collects real prices from 16 shares around the world

For teaching only. Not investment advice.
