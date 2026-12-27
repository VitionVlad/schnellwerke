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
@group(0) @binding(4) var lightingTexture : texture_2d_array<f32>;
@group(0) @binding(10) var attachmentSampler : sampler;
@group(0) @binding(6) var defferedTexture : texture_2d_array<f32>;
@group(0) @binding(3) var texTexture : texture_2d_array<f32>;
@group(0) @binding(9) var imageSampler : sampler;
@group(0) @binding(5) var lightingDepthTexture : texture_depth_2d_array;
@group(0) @binding(7) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(8) var shadowTexture : texture_depth_2d_array;

var<private> uv : vec2f;
var<private> gl_FragCoord : vec4f;
var<private> outColor : vec4f;

fn SampleRT(uv_1 : vec2f) -> vec3f
{
    return textureSample(lightingTexture, attachmentSampler, vec3f(uv_1, mi.resolutions.w).xy, i32(round(vec3f(uv_1, mi.resolutions.w).z))).xyz;
}

fn SampleMaterial(uv_1 : vec2f) -> vec4f
{
    return textureSample(defferedTexture, attachmentSampler, vec3f(uv_1, 1.0f).xy, i32(round(vec3f(uv_1, 1.0f).z)));
}

fn frag_main()
{
    let luv = vec2f(uv.x, uv.y);
    var screen_uv = gl_FragCoord.xy / mi.resolutions.xy;
    screen_uv.y = 1.0f - screen_uv.y;
    let param = screen_uv;
    let texel_color_behind = SampleRT(param);
    let param_1 = screen_uv;
    let covered = SampleMaterial(param_1).z > 0.100000001490116119384765625f;
    var mix_factor = 0.75f;
    if (covered)
    {
        mix_factor = 0.125f;
    }
    if (mi.addinfo.z > 0.0f)
    {
        let op = pow(textureSample(texTexture, imageSampler, vec3f(uv.x, -uv.y, 0.0f).xy, i32(round(vec3f(uv.x, -uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f)) / vec3f(16.0f);
        outColor = vec4f(mix(texel_color_behind, op, vec3f(mix_factor)), 1.0f);
    }
    else
    {
        let op_1 = pow(textureSample(texTexture, imageSampler, vec3f(uv.x, -uv.y, 0.0f).xy, i32(round(vec3f(uv.x, -uv.y, 0.0f).z))).xyz, vec3f(2.2000000476837158203125f));
        outColor = vec4f(mix(texel_color_behind, op_1, vec3f(mix_factor)), 1.0f);
    }
}

struct SPIRV_Cross_Input
{
    @location(0) uv : vec2f,
    @builtin(position) gl_FragCoord : vec4f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    uv = stage_input.uv;
    gl_FragCoord = stage_input.gl_FragCoord;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
