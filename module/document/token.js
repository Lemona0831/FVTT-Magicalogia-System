
export class ActorItemToken extends Token {

    /** @override  코어(clickLeft2 등)가 동기 권한 검사로 쓰므로 Promise 를 돌려주면 안 된다 */
    _canView(user, event) {
      if (this.actor) return this.actor.testUserPermission(user, "LIMITED");
      // 액터 없는 토큰: 핸드아웃 아이템을 맵에 놓은 토큰이면 그 아이템 권한으로 판단 (액터가 지워진 토큰은 볼 수 없음)
      const uuid = this.document.getFlag("magicalogia", "uuid");
      if (!uuid) return false;
      const item = fromUuidSync(uuid);
      return !!item?.testUserPermission?.(user, "LIMITED");
    }

    /** @override */
    async _onClickLeft2(event) {
      let sheet;
      if (!this.actor) {
        const uuid = this.document.getFlag("magicalogia", "uuid");
        if (!uuid) return ui.notifications.warn("TOKEN.WarningNoActor", { localize: true });
        const item = await fromUuid(uuid);
        sheet = item?.sheet;
        if (!sheet) return ui.notifications.warn("TOKEN.WarningNoActor", { localize: true });
      } else sheet = this.actor.sheet;

      if ( sheet.rendered ) {
        sheet.maximize();
        sheet.bringToTop();
      }
      else sheet.render(true, {token: this.document});
    }

  }
