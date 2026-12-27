diagnostic(off, derivative_uniformity);

struct MeshInput
{
    resolutions : vec4f,
    lightinfo : vec4f,
    t : mat4x4f,
    r : mat4x4f,
    s : mat4x4f,
    addinfo : vec4f,
    rtinfo : vec4f,
}

struct ShadowMatricesInput
{
    shadowViews : array<mat4x4f, 100>,
    lightpos : array<vec4f, 100>,
    lightcol : array<vec4f, 100>,
}

struct DefferedMatricesInput
{
    defferedMVP : array<mat4x4f, 10>,
    defferedMVPInverse : array<mat4x4f, 10>,
    deffpos : array<vec4f, 10>,
    deffrot : array<vec4f, 10>,
}

@group(0) @binding(0) var<uniform> mi : MeshInput;
@group(0) @binding(1) var<uniform> smi : ShadowMatricesInput;
@group(0) @binding(2) var<uniform> dmi : DefferedMatricesInput;
@group(0) @binding(3) var texTexture : texture_2d_array<f32>;
@group(0) @binding(9) var imageSampler : sampler;
@group(0) @binding(4) var lightingTexture : texture_2d_array<f32>;
@group(0) @binding(5) var lightingDepthTexture : texture_depth_2d_array;
@group(0) @binding(6) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(7) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(8) var shadowTexture : texture_depth_2d_array;
@group(0) @binding(10) var attachmentSampler : sampler;

var<private> uv : vec2f;
var<private> outColor : vec4f;
var<private> opos : vec3f;

fn field(p : ptr<function, vec2f>, t : f32, k : f32) -> f32
{
    (*p) += (vec2f(sin(((*p).y * 1.2999999523162841796875f) + (t * 0.4000000059604644775390625f)), cos(((*p).x * 1.10000002384185791015625f) - (t * 0.300000011920928955078125f))) * k);
    (*p) += (vec2f(sin(((*p).y * 2.099999904632568359375f) - (t * 0.60000002384185791015625f)), cos(((*p).x * 2.2999999523162841796875f) + (t * 0.5f))) * (k * 0.5f));
    return (sin(((*p).x * 1.5f) + (t * 0.20000000298023223876953125f)) + sin(((*p).y * 1.7000000476837158203125f) - (t * 0.25f))) + sin((((*p).x + (*p).y) * 1.10000002384185791015625f) + (t * 0.300000011920928955078125f));
}

fn edge(v : f32, th : f32) -> f32
{
    let w = max(fwidth(v), 9.9999997473787516355514526367188e-05f);
    return smoothstep(th - w, th + w, v);
}

fn frag_main()
{
    let base = pow(textureSample(texTexture, imageSampler, vec3f(uv.x, 1.0f - uv.y, 0.0f).xy, i32(round(vec3f(uv.x, 1.0f - uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f)) / vec3f(16.0f);
    let t = mi.rtinfo.x;
    let cps = clamp(mi.rtinfo.y / 2000.0f, 0.0f, 1.0f);
    let fps = clamp(mi.rtinfo.z / 2000.0f, 0.0f, 1.0f);
    let aspect = mi.resolutions.x / mi.resolutions.y;
    var p = ((uv - vec2f(0.5f)) * vec2f(aspect, 1.0f)) * 3.0f;
    p *= mix(0.800000011920928955078125f, 1.60000002384185791015625f, cps);
    let k = mix(0.4000000059604644775390625f, 1.2000000476837158203125f, fps);
    var param = p;
    let param_1 = t;
    let param_2 = k;
    let _206 = field(&param, param_1, param_2);
    let v = _206;
    let thOuter = 0.60000002384185791015625f;
    let thInner = 1.7000000476837158203125f;
    let param_3 = v;
    let param_4 = thOuter;
    let m1 = edge(param_3, param_4);
    let param_5 = v;
    let param_6 = thInner;
    let m2 = edge(param_5, param_6);
    var col = base;
    col = mix(col, base * 0.699999988079071044921875f, vec3f(m1));
    col = mix(col, base * 0.449999988079071044921875f, vec3f(m2));
    let w = max(fwidth(v), 9.9999997473787516355514526367188e-05f);
    let ink = 1.0f - smoothstep(0.0f, w * 2.0f, abs(v - thOuter));
    col = mix(col, base * 0.1500000059604644775390625f, vec3f(ink * 0.800000011920928955078125f));
    outColor = vec4f(col, 1.0f);
}

struct SPIRV_Cross_Input
{
    @location(0) uv : vec2f,
    @location(1) opos : vec3f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    uv = stage_input.uv;
    opos = stage_input.opos;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
