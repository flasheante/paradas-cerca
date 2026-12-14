import { render } from "preact";
import { registerSW } from "virtual:pwa-register";
import "./styles.css";
import "./state/auth";
import "./state/favorites";
import { App } from "./App";

render(<App />, document.getElementById("app")!);

registerSW({ immediate: true });
