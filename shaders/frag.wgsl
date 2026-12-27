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

const _390 : array<f32, 25> = array<f32, 25>(0.00390625f, 0.015625f, 0.0234375f, 0.015625f, 0.00390625f, 0.015625f, 0.0625f, 0.09375f, 0.0625f, 0.015625f, 0.0234375f, 0.09375f, 0.140625f, 0.09375f, 0.0234375f, 0.015625f, 0.0625f, 0.09375f, 0.0625f, 0.015625f, 0.00390625f, 0.015625f, 0.0234375f, 0.015625f, 0.00390625f);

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
@group(0) @binding(7) var defferedDepthTexture : texture_depth_2d_array;
@group(0) @binding(3) var texTexture : texture_2d_array<f32>;
@group(0) @binding(5) var lightingDepthTexture : texture_depth_2d_array;
@group(0) @binding(8) var shadowTexture : texture_depth_2d_array;
@group(0) @binding(9) var imageSampler : sampler;

var<private> fuv : vec2f;
var<private> outColor : vec4f;

fn SampleRT(uv : vec2f) -> vec3f
{
    return textureSample(lightingTexture, attachmentSampler, vec3f(uv, mi.resolutions.w).xy, i32(round(vec3f(uv, mi.resolutions.w).z))).xyz;
}

fn SampleNormal(uv : vec2f) -> vec3f
{
    return normalize(textureSample(defferedTexture, attachmentSampler, vec3f(uv, 2.0f).xy, i32(round(vec3f(uv, 2.0f).z))).xyz);
}

fn SampleDepth(uv : vec2f) -> f32
{
    return textureSampleLevel(defferedDepthTexture, attachmentSampler, uv, 0, 0);
}

fn Luminance(c : vec3f) -> f32
{
    return dot(c, vec3f(0.2125999927520751953125f, 0.715200006961822509765625f, 0.072200000286102294921875f));
}

fn EstimateVariance(uv : vec2f, texelSize : vec2f) -> f32
{
    var sumL = 0.0f;
    var sumL2 = 0.0f;
    for (var dy = -1; dy <= 1; dy++)
    {
        for (var dx = -1; dx <= 1; dx++)
        {
            let param = uv + (vec2f(f32(dx), f32(dy)) * texelSize);
            let param_1 = SampleRT(param);
            let lum = Luminance(param_1);
            sumL += lum;
            sumL2 += (lum * lum);
        }
    }
    let mean = sumL / 9.0f;
    let variance = max((sumL2 / 9.0f) - (mean * mean), 0.0f);
    return variance;
}

fn NormalWeight(nA : vec3f, nB : vec3f, sigmaNormal : f32) -> f32
{
    let d = max(dot(nA, nB), 0.0f);
    return pow(d, 1.0f / max(sigmaNormal, 0.001000000047497451305389404296875f));
}

fn DepthWeight(dA : f32, dB : f32) -> f32
{
    let diff = abs(dA - dB) / (abs(dA) + 0.001000000047497451305389404296875f);
    return exp((-diff) / 0.02099999971687793731689453125f);
}

fn LuminanceWeight(lumA : f32, lumB : f32, adaptiveSigma : f32) -> f32
{
    let diff = abs(lumA - lumB);
    return exp((-(diff * diff)) / (((2.0f * adaptiveSigma) * adaptiveSigma) + 9.9999997473787516355514526367188e-05f));
}

fn ColorWeight(cA : vec3f, cB : vec3f) -> f32
{
    let diff = cA - cB;
    let dist = dot(diff, diff);
    return exp((-dist) / 0.0450999997556209564208984375f);
}

fn LinearToSrgb(color : vec3f) -> vec3f
{
    let nonNegative = max(color, vec3f(0.0f));
    let linear = nonNegative * 12.92f;
    let srgb = (1.055f * pow(nonNegative, vec3f(1.0f / 2.4f))) - vec3f(0.055f);
    return select(srgb, linear, nonNegative <= vec3f(0.0031308f));
}

fn frag_main()
{
    let uv = fuv;
    let texelSize = vec2f(1.0f) / mi.resolutions.xy;
    let param = uv;
    let centerColor = SampleRT(param);
    let param_1 = uv;
    let centerNormal = SampleNormal(param_1);
    let param_2 = uv;
    let centerDepth = SampleDepth(param_2);
    let param_3 = centerColor;
    let centerLum = Luminance(param_3);
    if (centerDepth >= 0.99989998340606689453125f)
    {
        outColor = vec4f(LinearToSrgb(centerColor), 1.0f);
        return;
    }
    let passIndex = i32(mi.addinfo.y);
    let sigmaLum = max(mi.addinfo.z, 0.00999999977648258209228515625f);
    let sigmaNorm = max(mi.addinfo.w, 0.00999999977648258209228515625f);
    let stepSize = f32(1 << u32(passIndex));
    let param_4 = uv;
    let param_5 = texelSize;
    let variance = EstimateVariance(param_4, param_5);
    let adaptiveSigma = sigmaLum * (1.0f + (4.0f * sqrt(variance)));
    var colorAccum = vec3f(0.0f);
    var weightAccum = 0.0f;
    for (var row = 0; row < 5; row++)
    {
        for (var col = 0; col < 5; col++)
        {
            let offset = (vec2f(f32(col - 2), f32(row - 2)) * texelSize) * stepSize;
            let sampleUV = clamp(uv + offset, vec2f(0.0f), vec2f(1.0f));
            let param_6 = sampleUV;
            let sampleColor = SampleRT(param_6);
            let param_7 = sampleUV;
            let sampleNormal = SampleNormal(param_7);
            let param_8 = sampleUV;
            let sampleDepth = SampleDepth(param_8);
            let param_9 = sampleColor;
            let sampleLum = Luminance(param_9);
            if (sampleDepth >= 0.99989998340606689453125f)
            {
                continue;
            }
            let wKernel = _390[(row * 5) + col];
            let param_10 = centerNormal;
            let param_11 = sampleNormal;
            let param_12 = sigmaNorm;
            let wNormal = NormalWeight(param_10, param_11, param_12);
            let param_13 = centerDepth;
            let param_14 = sampleDepth;
            let wDepth = DepthWeight(param_13, param_14);
            let param_15 = centerLum;
            let param_16 = sampleLum;
            let param_17 = adaptiveSigma;
            let wLum = LuminanceWeight(param_15, param_16, param_17);
            let param_18 = centerColor;
            let param_19 = sampleColor;
            let wColor = ColorWeight(param_18, param_19);
            let w = (((wKernel * wNormal) * wDepth) * wLum) * wColor;
            colorAccum += (sampleColor * w);
            weightAccum += w;
        }
    }
    let denoised = colorAccum / vec3f(max(weightAccum, 9.9999997473787516355514526367188e-05f));
    let bwimg = ((0.20999999344348907470703125f * denoised.x) + (0.709999978542327880859375f * denoised.y)) + (0.070000000298023223876953125f * denoised.z);
    var fincolor = mix(denoised, vec3f(bwimg), vec3f(mi.rtinfo.x));
    fincolor = mix(fincolor, vec3f(1.0f), vec3f(mi.rtinfo.y));
    outColor = vec4f(LinearToSrgb(fincolor), 1.0f);
}

struct SPIRV_Cross_Input
{
    @location(0) fuv : vec2f,
}

struct SPIRV_Cross_Output
{
    @location(0) outColor : vec4f,
}

@fragment
fn main(stage_input : SPIRV_Cross_Input) -> SPIRV_Cross_Output
{
    fuv = stage_input.fuv;
    frag_main();
    var stage_output : SPIRV_Cross_Output;
    stage_output.outColor = outColor;
    return stage_output;
}
