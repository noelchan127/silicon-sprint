;; Silicon Sprint RAM read routine. Built into silicon-sprint.html as RAM_WASM_B64.
;; Rebuild: npm install --no-save wabt, then parseWat(..., {simd:true}).toBinary({}) and base64 the result.
(module
  (import "e" "m" (memory 1))
  ;; Sum memory from $p to $end (128 bytes per step) with 128-bit SIMD loads. Every byte loaded feeds the
  ;; returned value, so the browser can't skip any of the reading.
  (func (export "read") (param $p i32) (param $end i32) (result i32)
    (local $a v128) (local $b v128) (local $c v128) (local $d v128) (local $s v128)
    (block $done (loop $l
      (br_if $done (i32.ge_u (local.get $p) (local.get $end)))
      (local.set $a (i32x4.add (local.get $a) (v128.load offset=0 (local.get $p))))
      (local.set $b (i32x4.add (local.get $b) (v128.load offset=16 (local.get $p))))
      (local.set $c (i32x4.add (local.get $c) (v128.load offset=32 (local.get $p))))
      (local.set $d (i32x4.add (local.get $d) (v128.load offset=48 (local.get $p))))
      (local.set $a (i32x4.add (local.get $a) (v128.load offset=64 (local.get $p))))
      (local.set $b (i32x4.add (local.get $b) (v128.load offset=80 (local.get $p))))
      (local.set $c (i32x4.add (local.get $c) (v128.load offset=96 (local.get $p))))
      (local.set $d (i32x4.add (local.get $d) (v128.load offset=112 (local.get $p))))
      (local.set $p (i32.add (local.get $p) (i32.const 128)))
      (br $l)))
    (local.set $s (i32x4.add (i32x4.add (local.get $a) (local.get $b)) (i32x4.add (local.get $c) (local.get $d))))
    (i32.add (i32.add (i32x4.extract_lane 0 (local.get $s)) (i32x4.extract_lane 1 (local.get $s)))
             (i32.add (i32x4.extract_lane 2 (local.get $s)) (i32x4.extract_lane 3 (local.get $s)))))
)
