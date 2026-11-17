(() => {
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.js';
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (file) (0, eval)(await file.text());
  };
  picker.click();
})();
