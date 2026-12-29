import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import "./theme/theme.css";
import "./theme/design.css";
import App from "./App";
import { ConfigProvider } from "antd";
import { antdTheme } from "./theme/theme";
import reportWebVitals from "./reportWebVitals";
import { BrowserRouter } from "react-router-dom";
import axios from "axios";
import { Provider } from "react-redux";
import store from "./redux/store";
import { endSession } from "./lib/session";

axios.defaults.baseURL = process.env.REACT_APP_BASE_URL;

// A logged-in request refused because the token has ended (T30): log out
// with a plain message. The session guard does the log-out.
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const sentToken = String(error.config?.headers?.Authorization ?? "").startsWith("Bearer ");
    if (error.response?.status === 401 && sentToken && localStorage.getItem("token")) endSession("expired");
    return Promise.reject(error);
  }
);

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <Provider store={store}>
    <BrowserRouter>
      {/* The "Sunshine" theme for every Ant Design part (theme/theme.js) */}
      <ConfigProvider theme={antdTheme}>
        <App />
      </ConfigProvider>
    </BrowserRouter>
  </Provider>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
