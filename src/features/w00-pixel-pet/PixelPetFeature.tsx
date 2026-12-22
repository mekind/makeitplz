import { PetSprite } from "@/components/PixelPet";
import { useLab } from "@/lib/lab";
import { useToast } from "@/lib/toast";

export default function PixelPetFeature() {
  const lab = useLab();
  const toast = useToast();
  const on = lab.pixelPet && !lab.safe;

  return (
    <section className="pet-feature" aria-label="픽셀 펫 스위치">
      <p className="kicker">WEEK 0 · 장난감</p>
      <h2>픽셀 펫 스위치</h2>
      <div className="pet-stage">
        <div className="stage-walker">
          <PetSprite />
        </div>
      </div>
      <p>스위치를 켜면 이 펫이 화면 아래를 왔다 갔다 해요. 광장에서도 그대로 돌아다녀요.</p>
      <button
        type="button"
        className="btn btn-lime"
        disabled={lab.safe}
        onClick={() => {
          const next = !lab.pixelPet;
          lab.setPixelPet(next);
          toast(next ? "펫이 화면 아래에서 걷기 시작했어요." : "펫을 쉬게 했어요.");
        }}
      >
        {on ? "펫 끄기" : "실험실에서 펫 켜기"}
      </button>
      {lab.safe ? <p className="muted">클린 모드에서는 실험 효과가 꺼져 있어요.</p> : null}
    </section>
  );
}
