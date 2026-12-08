const { createApp, ref } = Vue;

createApp({
  setup() {
    const loggedIn = ref(false);
    const loggingIn = ref(false);
    const username = ref("wangdao");
    const password = ref("123456");
    const enterprises = ref([]);
    const enterpriseId = ref("");
    const word = ref("薄盐酱油");
    const status = ref("先登录。出现滑块时划完再点继续。广告不入库。");
    const busy = ref(false);
    const waiting = ref(false);
    let run = 0;

    window.desk.onStatus((payload) => {
      if (payload.message) status.value = payload.message;
      waiting.value = !!payload.waiting;
      if (payload.busy) busy.value = true;
    });

    async function login() {
      loggingIn.value = true;
      try {
        const result = await window.desk.login({
          username: username.value.trim(),
          password: password.value,
        });
        if (!result.ok) {
          status.value = result.message;
          return;
        }
        enterprises.value = result.enterprises;
        enterpriseId.value = result.enterprises[0]?.id || "";
        loggedIn.value = true;
        status.value = result.enterprises.length ? "选择品牌后抓取。" : "管理后台还没有企业。";
      } finally {
        loggingIn.value = false;
      }
    }

    async function capture() {
      const mine = ++run;
      busy.value = true;
      waiting.value = false;
      try {
        const result = await window.desk.capture({
          enterpriseId: enterpriseId.value,
          keyword: word.value.trim(),
        });
        if (mine === run) status.value = result.message;
      } finally {
        if (mine !== run) return;
        busy.value = false;
        waiting.value = false;
      }
    }

    function next() {
      window.desk.continue();
    }

    return {
      loggedIn,
      loggingIn,
      username,
      password,
      enterprises,
      enterpriseId,
      word,
      status,
      busy,
      waiting,
      login,
      capture,
      next,
    };
  },
}).use(ElementPlus, { locale: ElementPlusLocaleZhCn }).mount("#app");
