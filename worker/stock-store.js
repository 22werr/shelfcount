import { DurableObject } from "cloudflare:workers";
import { passwordProblem } from "../public/js/shared/access.js";
import { StockService, createUser } from "../public/js/shared/service.js";
import { updateHistory } from "../public/js/shared/stock.js";

export class StockStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.service = new StockService(ctx.storage, { firstUsers: () => this.firstUsers() });
  }

  // The first admin comes from the ADMIN_PASSWORD secret. It is used only while there are no users.
  async firstUsers() {
    const password = this.env.ADMIN_PASSWORD;
    if (!password) {
      console.error("Set the ADMIN_PASSWORD secret to create the first admin account.");
      return [];
    }
    const problem = passwordProblem(password);
    if (problem) {
      console.error(`ADMIN_PASSWORD was refused: ${problem}`);
      return [];
    }
    return [await createUser({ username: "admin", name: "Admin", password, role: "admin" }, Date.now())];
  }

  handle(request) {
    return this.service.handle(request);
  }

  async backup() {
    const state = await this.service.loadState();
    if (updateHistory(state, Date.now())) await this.service.saveState(state);
    return state;
  }
}
