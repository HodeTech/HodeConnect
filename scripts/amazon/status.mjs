import { mailStatus } from "./aws.mjs";

try {
  const report = await mailStatus(process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  console.log(
    "Yalnız hesap ve alan adı durumu. Rol, kota, geri bildirim ve canlı geçiş onayı ayrıca kontrol edilir.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
