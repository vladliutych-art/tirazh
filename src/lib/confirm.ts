// Опасные действия (удалить, отключить, заблокировать) сервер выполняет только с отметкой
// «подтверждено» — её ставит кнопка после «ОК» в окне подтверждения (см. SubmitButton).
export const NOT_CONFIRMED = "Подтвердите действие: обновите страницу и нажмите кнопку ещё раз.";

export function isConfirmed(formData: FormData) {
  return formData.get("confirmed") === "1";
}
